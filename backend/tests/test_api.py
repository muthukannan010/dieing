import os
import unittest
from io import BytesIO
from unittest.mock import patch

import jwt
from openpyxl import load_workbook

from backend.app import app


class FakeQuery:
    def __init__(self, database, table):
        self.database = database
        self.table = table
        self.columns = "*"
        self.filters = []

    def select(self, columns):
        self.columns = columns
        return self

    def eq(self, field, value):
        self.filters.append(("eq", field, value))
        return self

    def in_(self, field, values):
        self.filters.append(("in", field, values))
        return self

    def order(self, *_args, **_kwargs):
        return self

    def limit(self, _count):
        return self

    def execute(self):
        self.database.queries.append((self.table, self.columns, self.filters))
        if self.table == "orders" and self.columns == "id, quantity_kg, status":
            return FakeResult([
                {"id": 11, "quantity_kg": 25, "status": "Scheduled"},
                {"id": 12, "quantity_kg": 50, "status": "Completed"},
            ])
        if self.table == "orders":
            return FakeResult([
                {
                    "id": 11,
                    "customer_id": 7,
                    "order_no": "OWN-ORDER",
                    "customers": {"name": "Current Customer"},
                    "fabric_types": {"name": "Cotton"},
                }
            ])
        if self.table == "production_batches":
            return FakeResult([{"order_id": 11, "status": "Dyeing"}])
        if self.table == "inventory":
            return FakeResult([{"id": 3, "item_name": "Dye", "item_type": "Chemical", "quantity": 4, "unit": "KG", "threshold": 5}])
        return FakeResult([])


class FakeResult:
    def __init__(self, data):
        self.data = data


class FakeDatabase:
    def __init__(self):
        self.queries = []

    def table(self, name):
        return FakeQuery(self, name)


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()
        app.config["TESTING"] = True
        self.secret = "test-secret-for-unit-tests"
        self.secret_patch = patch.dict(os.environ, {"JWT_SECRET": self.secret})
        self.secret_patch.start()
        self.token = jwt.encode(
            {"id": 1, "username": "admin", "email": "admin@example.test", "role": "Super Admin"},
            self.secret,
            algorithm="HS256",
        )

    def tearDown(self):
        self.secret_patch.stop()

    def test_health_does_not_connect_to_database(self):
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json["success"])

    def test_auth_session_check_returns_anonymous_for_missing_token(self):
        response = self.client.get("/api/auth/me")
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json["data"])

    def test_auth_session_check_returns_current_user(self):
        self.client.set_cookie("token", self.token)
        response = self.client.get("/api/auth/me")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["data"]["username"], "admin")

    def test_auth_session_check_clears_invalid_token(self):
        self.client.set_cookie("token", "invalid")
        response = self.client.get("/api/auth/me")
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json["data"])
        self.assertIn("token=;", response.headers["Set-Cookie"])

    def test_calculator_requires_authentication(self):
        response = self.client.post("/api/calculate/fabric", json={"gsm": 200, "width": 1.8, "length": 1000})
        self.assertEqual(response.status_code, 401)

    def test_fabric_calculator_returns_expected_values(self):
        response = self.client.post(
            "/api/calculate/fabric",
            headers={"Authorization": f"Bearer {self.token}"},
            json={"gsm": 200, "width": 1.8, "length": 1000},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["data"], {
            "weight": 360.0,
            "waterRequirement": 3600,
            "dyeRequirement": 7.2,
            "processingCost": 1080.0,
        })

    def test_invalid_hex_color_is_rejected(self):
        response = self.client.get(
            "/api/colors/match?hex=not-a-color",
            headers={"Authorization": f"Bearer {self.token}"},
        )
        self.assertEqual(response.status_code, 400)
        self.assertFalse(response.json["success"])

    def test_color_match_returns_palette(self):
        response = self.client.get(
            "/api/colors/match?hex=%234CAF50",
            headers={"Authorization": f"Bearer {self.token}"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["data"]["hex"], "#4CAF50")
        self.assertEqual(len(response.json["data"]["analogous"]), 2)

    def test_public_registration_cannot_assign_staff_roles(self):
        with patch("backend.api.get_supabase", side_effect=AssertionError("Database must not be accessed")):
            response = self.client.post(
                "/api/auth/register",
                json={"username": "attacker", "email": "attacker@example.test", "password": "password123", "role": "Super Admin"},
            )
        self.assertEqual(response.status_code, 403)

    def test_registration_logs_database_initialization_failure(self):
        with patch("backend.api.get_supabase", side_effect=RuntimeError("Supabase client unavailable")):
            with self.assertLogs("backend.app", level="ERROR"):
                response = self.client.post(
                    "/api/auth/register",
                    json={"username": "newuser", "email": "newuser@example.test", "password": "password123"},
                )
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.json["message"], "Internal server error.")

    def test_customer_dashboard_queries_only_the_customer_records(self):
        database = FakeDatabase()
        with patch("backend.api.get_supabase", return_value=database), patch("backend.api._user_for_customer", return_value=7):
            response = self.client.get(
                "/api/dashboard/stats",
                headers={"Authorization": f"Bearer {jwt.encode({'id': 2, 'email': 'customer@example.test', 'role': 'Customer'}, self.secret, algorithm='HS256')}"},
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["data"]["totalOrders"], 2)
        self.assertEqual(response.json["data"]["recentOrders"][0]["order_no"], "OWN-ORDER")
        self.assertEqual({query[0] for query in database.queries}, {"orders", "production_batches"})
        self.assertTrue(all(("eq", "customer_id", 7) in query[2] for query in database.queries if query[0] == "orders"))

    def test_machine_operator_can_read_inventory_for_factory_map(self):
        database = FakeDatabase()
        token = jwt.encode({"id": 3, "role": "Machine Operator"}, self.secret, algorithm="HS256")
        with patch("backend.api.get_supabase", return_value=database):
            response = self.client.get("/api/inventory", headers={"Authorization": f"Bearer {token}"})
            mutation = self.client.post("/api/inventory", headers={"Authorization": f"Bearer {token}"}, json={})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["data"]["suppliers"], [])
        self.assertEqual(mutation.status_code, 403)
        inventory_queries = [query for query in database.queries if query[0] == "inventory"]
        self.assertEqual(inventory_queries[0][1], "id, item_name, item_type, quantity, unit, threshold")
        self.assertNotIn("suppliers", {query[0] for query in database.queries})

    def test_report_export_is_authenticated_and_safe_for_spreadsheet_formulas(self):
        payload = {
            "type": "daily",
            "columns": [{"key": "metric", "label": "Metric"}],
            "rows": [{"metric": "=1+1"}],
        }
        unauthorized = self.client.post("/api/reports/export", json=payload)
        token = jwt.encode({"id": 4, "role": "Factory Manager"}, self.secret, algorithm="HS256")
        response = self.client.post(
            "/api/reports/export",
            headers={"Authorization": f"Bearer {token}"},
            json=payload,
        )
        self.assertEqual(unauthorized.status_code, 401)
        self.assertEqual(response.status_code, 200)
        workbook = load_workbook(BytesIO(response.data))
        self.assertEqual(workbook.active["A2"].value, "'=1+1")


if __name__ == "__main__":
    unittest.main()
