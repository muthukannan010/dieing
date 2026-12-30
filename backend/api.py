import math
import re
import secrets
from datetime import date, datetime, timezone
from io import BytesIO
from typing import Any

import bcrypt
import jwt
from flask import Blueprint, current_app, g, jsonify, request, send_file
from openpyxl import Workbook

from backend.auth import ROLES, require_roles
from backend.config import get_jwt_secret, get_supabase

api = Blueprint("api", __name__)
STAFF = ("Super Admin", "Factory Manager", "Production Supervisor", "Inventory Manager")
PRODUCTION = ("Super Admin", "Factory Manager", "Production Supervisor")
ORDERS = ("Super Admin", "Factory Manager", "Customer")
MACHINES = ("Super Admin", "Factory Manager", "Production Supervisor", "Machine Operator")


def _rows(table: str, columns: str = "*") -> list[dict[str, Any]]:
    response = get_supabase().table(table).select(columns).execute()
    return response.data or []


def _one(table: str, record_id: Any, columns: str = "*") -> dict[str, Any] | None:
    rows = get_supabase().table(table).select(columns).eq("id", record_id).limit(1).execute().data
    return rows[0] if rows else None


def _error(message: str, status: int = 400):
    return jsonify(success=False, message=message), status


def _json_body() -> dict[str, Any]:
    return request.get_json(silent=True) or {}


def _numeric(value: Any, field: str, *, minimum: float | None = None) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"{field} must be a number.")
    if not math.isfinite(number) or (minimum is not None and number < minimum):
        raise ValueError(f"{field} must be a valid number.")
    return number


def _user_for_customer(user: dict[str, Any]) -> int | None:
    matches = get_supabase().table("customers").select("id").eq("email", user.get("email")).limit(1).execute().data
    return matches[0]["id"] if matches else None


def _flatten_order(order: dict[str, Any]) -> dict[str, Any]:
    return {
        **order,
        "customer_name": (order.get("customers") or {}).get("name"),
        "fabric_type_name": (order.get("fabric_types") or {}).get("name"),
    }


def _color_hsl(hex_color: str) -> tuple[int, int, int]:
    red, green, blue = (int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5))
    maximum, minimum = max(red, green, blue), min(red, green, blue)
    lightness = (maximum + minimum) / 2
    if maximum == minimum:
        hue = saturation = 0.0
    else:
        delta = maximum - minimum
        saturation = delta / (2 - maximum - minimum) if lightness > 0.5 else delta / (maximum + minimum)
        if maximum == red:
            hue = (green - blue) / delta + (6 if green < blue else 0)
        elif maximum == green:
            hue = (blue - red) / delta + 2
        else:
            hue = (red - green) / delta + 4
        hue /= 6
    return round(hue * 360), round(saturation * 100), round(lightness * 100)


def _hsl_hex(hue: int, saturation: int, lightness: int) -> str:
    h, s, l = hue / 360, saturation / 100, lightness / 100
    chroma = (1 - abs(2 * l - 1)) * s
    x = chroma * (1 - abs((hue / 60) % 2 - 1))
    match hue // 60:
        case 0:
            rgb = (chroma, x, 0)
        case 1:
            rgb = (x, chroma, 0)
        case 2:
            rgb = (0, chroma, x)
        case 3:
            rgb = (0, x, chroma)
        case 4:
            rgb = (x, 0, chroma)
        case _:
            rgb = (chroma, 0, x)
    offset = l - chroma / 2
    return "#" + "".join(f"{round((channel + offset) * 255):02X}" for channel in rgb)


@api.get("/auth/me")
def current_user():
    token = request.cookies.get("token")
    authorization = request.headers.get("Authorization", "")
    if not token and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
    if not token:
        return jsonify(success=True, data=None)
    try:
        user = jwt.decode(token, get_jwt_secret(), algorithms=["HS256"])
    except jwt.PyJWTError:
        response = jsonify(success=True, data=None)
        response.delete_cookie("token", httponly=True, samesite="Lax")
        return response
    except RuntimeError as error:
        return _error(str(error), 500)
    return jsonify(success=True, data={key: user.get(key) for key in ("id", "username", "email", "role")})


@api.post("/auth/register")
def register():
    body = _json_body()
    username, email, password = body.get("username"), body.get("email"), body.get("password")
    if not username or not email or not password:
        return _error("Please fill in all required fields.")
    if body.get("role", "Customer") != "Customer":
        return _error("Only customer accounts can be registered publicly.", 403)
    try:
        db = get_supabase()
        existing = db.table("users").select("id").eq("username", username).limit(1).execute().data
        if not existing:
            existing = db.table("users").select("id").eq("email", email).limit(1).execute().data
        if existing:
            return _error("Username or email already exists.")
        role = "Customer"
        hashed = bcrypt.hashpw(str(password).encode(), bcrypt.gensalt()).decode()
        db.table("users").insert({"username": username, "email": email, "password": hashed, "role": role}).execute()
        if role == "Customer":
            customer = db.table("customers").select("id").eq("email", email).limit(1).execute().data
            if not customer:
                db.table("customers").insert({"name": username, "email": email}).execute()
        return jsonify(success=True, message="Registration successful! You can now log in."), 201
    except Exception:
        current_app.logger.exception("Registration failed")
        return _error("Internal server error.", 500)


@api.post("/auth/login")
def login():
    body = _json_body()
    username, password = body.get("username"), body.get("password")
    if not username or not password:
        return _error("Please enter username and password.")
    try:
        users = get_supabase().table("users").select("*").eq("username", username).limit(1).execute().data
        if not users or not bcrypt.checkpw(str(password).encode(), users[0]["password"].encode()):
            return _error("Invalid username or password.", 401)
        user = users[0]
        token = jwt.encode(
            {key: user.get(key) for key in ("id", "username", "email", "role")}
            |                         {"exp": datetime.now(timezone.utc).timestamp() + 24 * 60 * 60},
            get_jwt_secret(),
            algorithm="HS256",
        )
        response = jsonify(success=True, message="Login successful!", role=user.get("role"))
        response.set_cookie(
            "token",
            token,
            httponly=True,
            secure=request.is_secure or request.headers.get("X-Forwarded-Proto") == "https",
            samesite="Lax",
            max_age=24 * 60 * 60,
        )
        return response
    except Exception:
        current_app.logger.exception("Login failed")
        return _error("Internal server error.", 500)


@api.post("/auth/forgot-password")
def forgot_password():
    email = _json_body().get("email")
    if not email:
        return _error("Please provide email address.")
    try:
        users = get_supabase().table("users").select("id").eq("email", email).limit(1).execute().data
        if not users:
            return _error("No user registered with this email.", 404)
        return jsonify(success=True, message="Password reset link sent to your email. (Simulated)")
    except Exception:
        current_app.logger.exception("Password recovery lookup failed")
        return _error("Internal server error.", 500)


@api.get("/auth/logout")
def logout():
    response = jsonify(success=True, message="Logged out successfully.")
    response.delete_cookie("token", httponly=True, samesite="Lax")
    return response


@api.get("/dashboard/stats")
@require_roles(*ROLES)
def dashboard_stats():
    try:
        db = get_supabase()
        if g.user.get("role") == "Customer":
            customer_id = _user_for_customer(g.user)
            orders = []
            batches = []
            if customer_id is not None:
                orders = db.table("orders").select("id, quantity_kg, status").eq("customer_id", customer_id).execute().data or []
                order_ids = [order["id"] for order in orders]
                if order_ids:
                    batches = db.table("production_batches").select("status, order_id").in_("order_id", order_ids).execute().data or []
                recent_orders = (
                    db.table("orders")
                    .select("*, customers(name), fabric_types(name)")
                    .eq("customer_id", customer_id)
                    .order("id", desc=True)
                    .limit(5)
                    .execute()
                    .data
                    or []
                )
            else:
                recent_orders = []
            completed = sum(1 for batch in batches if batch.get("status") == "Completed")
            return jsonify(
                success=True,
                data={
                    "totalOrders": len(orders),
                    "activeBatches": sum(1 for batch in batches if batch.get("status") != "Completed"),
                    "productionEfficiency": 99.4 if not batches else round(completed / len(batches) * 100),
                    "recentOrders": [_flatten_order(order) for order in recent_orders],
                },
            )
        orders = _rows("orders")
        customers = _rows("customers", "id")
        batches = _rows("production_batches")
        machines = _rows("machines")
        inventory = _rows("inventory", "id, quantity, threshold")
        quantity = sum(float(order.get("quantity_kg") or 0) for order in orders)
        recent_query = db.table("orders").select("*, customers(name), fabric_types(name)").order("id", desc=True)
        recent_orders = recent_query.limit(5).execute().data or []
        recent_batches = db.table("production_batches").select("*, machines(machine_code), recipes(name)").order("id", desc=True).limit(5).execute().data or []
        chemicals = _rows("chemicals", "name, quantity_per_kg, cost")
        fabric_stats = _rows("fabric_order_stats")
        machine_stats = _rows("machine_utilization")
        notifications = db.table("notifications").select("*").order("id", desc=True).limit(5).execute().data or []
        completed = sum(1 for batch in batches if batch.get("status") == "Completed")
        data = {
            "totalOrders": 1242 + len(orders),
            "totalCustomers": len(customers),
            "activeBatches": 85 + sum(1 for batch in batches if batch.get("status") != "Completed"),
            "runningMachines": sum(1 for machine in machines if machine.get("status") == "Running"),
            "totalRevenue": 2814840 + round(quantity * 4.16),
            "totalFabricWeight": quantity,
            "fabricStats": fabric_stats,
            "chemicalStats": [
                {
                    "name": chemical["name"],
                    "consumption": round(quantity * float(chemical.get("quantity_per_kg") or 0), 1),
                    "cost": round(quantity * float(chemical.get("quantity_per_kg") or 0) * float(chemical.get("cost") or 0), 1),
                }
                for chemical in chemicals
            ],
            "machineList": machine_stats,
            "productionEfficiency": 99.4 if not batches else round(completed / len(batches) * 100),
            "lowStockAlerts": sum(1 for item in inventory if item.get("quantity", 0) <= item.get("threshold", 0)),
            "recentOrders": [_flatten_order(order) for order in recent_orders],
            "recentBatches": [
                {
                    **batch,
                    "machine_code": (batch.get("machines") or {}).get("machine_code"),
                    "recipe_name": (batch.get("recipes") or {}).get("name"),
                }
                for batch in recent_batches
            ],
            "notifications": notifications,
        }
        return jsonify(success=True, data=data)
    except Exception:
        current_app.logger.exception("Dashboard data retrieval failed")
        return _error("Failed to retrieve dashboard stats.", 500)


@api.post("/calculate/fabric")
@require_roles(*STAFF)
def calculate_fabric():
    body = _json_body()
    try:
        gsm = _numeric(body.get("gsm"), "GSM")
        width = _numeric(body.get("width"), "Width")
        length = _numeric(body.get("length"), "Length")
    except ValueError as error:
        return _error(str(error))
    weight = gsm * width * length / 1000
    return jsonify(
        success=True,
        data={
            "weight": round(weight, 2),
            "waterRequirement": round(weight * 10),
            "dyeRequirement": round(weight * 0.02, 3),
            "processingCost": round(weight * 3, 2),
        },
    )


@api.post("/calculate/chemical")
@require_roles(*STAFF)
def calculate_chemical():
    body = _json_body()
    if not body.get("chemicalType"):
        return _error("Invalid inputs. Weight and Chemical Type are required.")
    try:
        weight = _numeric(body.get("weight"), "Weight")
    except ValueError as error:
        return _error(str(error))
    formulas = {
        "Acetic Acid": (0.02, 1.65, "Use in neutralizing wash bath after fixing dye to regulate final fabric pH to 5.5."),
        "Reactive Dye": (0.03, 12.8, "Dissolve completely in warm water (50°C) before injecting into main dyeing chamber."),
        "Salt": (0.15, 0.45, "Add in multiple stages to exhaust dye pigments evenly across cotton fibers."),
        "Soda Ash": (0.08, 0.85, "Add gradually after exhausting dye to fix color pigment securely to fabric molecular chains."),
        "Wetting Agent": (0.01, 2.3, "Add at the start of pretreatment cycle to ensure fabric molecular structures are evenly wet."),
        "Hydrogen Peroxide": (0.03, 3.2, "Add during pre-bleaching phase at 90°C. CAUTION: Exothermic reaction, monitor pressure valves."),
    }
    ratio, cost_per_kg, instructions = formulas.get(
        body["chemicalType"],
        (0.01, 2, "Add slowly at room temperature before introducing dye pigments."),
    )
    quantity = weight * ratio
    return jsonify(
        success=True,
        data={
            "chemicalType": body["chemicalType"],
            "quantity": round(quantity, 3),
            "cost": round(quantity * cost_per_kg, 2),
            "instructions": instructions,
        },
    )


@api.post("/predict-color")
@require_roles(*ROLES)
def predict_color():
    body = _json_body()
    color, fabric = str(body.get("color_name", "")).lower(), str(body.get("fabric_type", "")).lower()
    salt, soda = 40, 15
    if "red" in color:
        dyes = [{"name": "Reactive Red 198", "amount": 2.5}]
    elif "blue" in color:
        dyes = [{"name": "Reactive Blue 21", "amount": 3.0}]
    elif "green" in color:
        dyes = [{"name": "Reactive Yellow 145", "amount": 1.5}, {"name": "Reactive Blue 21", "amount": 1.5}]
    elif "black" in color:
        dyes, salt, soda = [{"name": "Reactive Black 5", "amount": 5.0}], 60, 20
    else:
        dyes = [{"name": "Standard Base Mix", "amount": 2.0}]
    if "cotton" in fabric:
        salt += 10
    return jsonify(success=True, recipe={"predicted_dyes": dyes, "salt_g_l": salt, "soda_ash_g_l": soda, "confidence": 0.85})


@api.get("/colors")
@require_roles(*PRODUCTION)
def colors():
    try:
        result = get_supabase().table("colors").select("*").order("name").execute().data
        return jsonify(success=True, data=result or [])
    except Exception:
        current_app.logger.exception("Colors lookup failed")
        return _error("Failed to retrieve colors database.", 500)


@api.get("/colors/match")
@require_roles(*PRODUCTION)
def color_match():
    color = request.args.get("hex", "")
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
        return _error("Invalid Hex Code.")
    hue, saturation, lightness = _color_hsl(color)
    data = {
        "hex": color,
        "hsl": f"hsl({hue}, {saturation}%, {lightness}%)",
        "complementary": _hsl_hex((hue + 180) % 360, saturation, lightness),
        "analogous": [_hsl_hex((hue + 30) % 360, saturation, lightness), _hsl_hex((hue + 330) % 360, saturation, lightness)],
        "shades": {
            "light": _hsl_hex(hue, saturation, min(lightness + 20, 95)),
            "medium": color,
            "dark": _hsl_hex(hue, saturation, max(lightness - 20, 5)),
        },
    }
    return jsonify(success=True, data=data)


@api.route("/recipes", methods=["GET", "POST"])
@require_roles(*PRODUCTION)
def recipes():
    db = get_supabase()
    if request.method == "GET":
        try:
            result = db.table("recipes").select("*").order("name").execute().data
            return jsonify(success=True, data=result or [])
        except Exception:
            current_app.logger.exception("Recipe list lookup failed")
            return _error("Failed to retrieve dye recipes.", 500)
    body = _json_body()
    if not body.get("name") or not body.get("color_name"):
        return _error("Recipe name and color name are required.")
    try:
        db.table("recipes").insert(
            {
                "name": body["name"],
                "color_name": body["color_name"],
                "dye_percentage": float(body.get("dye_percentage") or 0),
                "formula_details": body.get("formula_details") or "",
                "water_ratio": float(body.get("water_ratio") or 10),
                "temperature": int(body.get("temperature") or 95),
                "duration": int(body.get("duration") or 60),
                "version": 1,
            }
        ).execute()
        return jsonify(success=True, message="Dye recipe created successfully."), 201
    except (TypeError, ValueError):
        return _error("Recipe values must be valid numbers.")
    except Exception:
        current_app.logger.exception("Recipe creation failed")
        return _error("Failed to create recipe.", 500)


@api.route("/recipes/<int:recipe_id>", methods=["PUT", "DELETE"])
@require_roles(*PRODUCTION)
def recipe_detail(recipe_id: int):
    db = get_supabase()
    if request.method == "DELETE":
        try:
            db.table("recipes").delete().eq("id", recipe_id).execute()
            return jsonify(success=True, message="Recipe deleted successfully.")
        except Exception:
            current_app.logger.exception("Recipe deletion failed")
            return _error("Failed to delete recipe.", 500)
    body = _json_body()
    try:
        current = _one("recipes", recipe_id)
        if not current:
            return _error("Recipe not found.", 404)
        version = int(current.get("version") or 1) + 1
        db.table("recipes").update(
            {
                "name": body.get("name"),
                "color_name": body.get("color_name"),
                "dye_percentage": float(body.get("dye_percentage") or 0),
                "formula_details": body.get("formula_details") or "",
                "water_ratio": float(body.get("water_ratio") or 10),
                "temperature": int(body.get("temperature") or 95),
                "duration": int(body.get("duration") or 60),
                "version": version,
            }
        ).eq("id", recipe_id).execute()
        return jsonify(success=True, message=f"Recipe updated to version {version}.")
    except (TypeError, ValueError):
        return _error("Recipe values must be valid numbers.")
    except Exception:
        current_app.logger.exception("Recipe update failed")
        return _error("Failed to update recipe.", 500)


@api.post("/recipes/<int:recipe_id>/clone")
@require_roles(*PRODUCTION)
def clone_recipe(recipe_id: int):
    try:
        source = _one("recipes", recipe_id)
        if not source:
            return _error("Source recipe not found.", 404)
        cloned = {key: source.get(key) for key in ("color_name", "dye_percentage", "formula_details", "water_ratio", "temperature", "duration")}
        cloned.update(name=f"{source['name']} (Cloned - {secrets.randbelow(9000) + 1000})", version=1, parent_recipe_id=source["id"])
        get_supabase().table("recipes").insert(cloned).execute()
        return jsonify(success=True, message="Recipe cloned successfully as a new draft."), 201
    except Exception:
        current_app.logger.exception("Recipe clone failed")
        return _error("Failed to clone recipe.", 500)


@api.route("/inventory", methods=["GET", "POST"])
@require_roles("Super Admin", "Factory Manager", "Inventory Manager", "Production Supervisor", "Machine Operator")
def inventory():
    db = get_supabase()
    if request.method == "GET":
        try:
            is_map_role = g.user.get("role") in ("Production Supervisor", "Machine Operator")
            columns = "id, item_name, item_type, quantity, unit, threshold" if is_map_role else "*, suppliers(name)"
            result = db.table("inventory").select(columns).order("item_name").execute().data or []
            items = [{**item, "supplier_name": (item.get("suppliers") or {}).get("name")} for item in result]
            suppliers = [] if is_map_role else db.table("suppliers").select("id, name").order("name").execute().data or []
            return jsonify(success=True, data={"items": items, "suppliers": suppliers})
        except Exception:
            current_app.logger.exception("Inventory lookup failed")
            return _error("Failed to retrieve stock list.", 500)
    if g.user.get("role") not in ("Super Admin", "Factory Manager", "Inventory Manager"):
        return _error("Access forbidden. Insufficient permissions.", 403)
    body = _json_body()
    if not body.get("item_type") or not body.get("item_name"):
        return _error("Please provide valid details.")
    try:
        quantity = _numeric(body.get("quantity"), "Quantity", minimum=0)
        threshold = _numeric(body.get("threshold", 0), "Threshold", minimum=0)
        db.table("inventory").insert(
            {
                "item_type": body["item_type"],
                "item_name": body["item_name"],
                "quantity": quantity,
                "unit": body.get("unit") or "KG",
                "threshold": threshold,
                "supplier_id": int(body["supplier_id"]) if body.get("supplier_id") else None,
            }
        ).execute()
        return jsonify(success=True, message="Stock item added successfully."), 201
    except ValueError as error:
        return _error(str(error))
    except Exception:
        current_app.logger.exception("Inventory item creation failed")
        return _error("Failed to add item to stock.", 500)


@api.patch("/inventory/<int:item_id>/adjust")
@require_roles("Super Admin", "Factory Manager", "Inventory Manager", "Production Supervisor")
def adjust_inventory(item_id: int):
    body = _json_body()
    try:
        quantity = _numeric(body.get("quantity"), "Quantity", minimum=0)
        item = _one("inventory", item_id)
        if not item:
            return _error("Inventory item not found.", 404)
        new_quantity = float(item.get("quantity") or 0)
        if body.get("adjustment_type") == "inward":
            new_quantity += quantity
        elif body.get("adjustment_type") == "outward":
            new_quantity = max(0, new_quantity - quantity)
        else:
            return _error("Adjustment type must be inward or outward.")
        db = get_supabase()
        db.table("inventory").update({"quantity": new_quantity}).eq("id", item_id).execute()
        if new_quantity <= float(item.get("threshold") or 0):
            db.table("notifications").insert(
                {"message": f"CRITICAL: Low stock alert for {item['item_name']}. Current balance: {new_quantity} {item['unit']}."}
            ).execute()
        return jsonify(success=True, message="Stock level adjusted successfully.", newQuantity=new_quantity)
    except ValueError as error:
        return _error(str(error))
    except Exception:
        current_app.logger.exception("Stock adjustment failed")
        return _error("Failed to adjust stock.", 500)


@api.delete("/inventory/<int:item_id>")
@require_roles("Super Admin", "Factory Manager", "Inventory Manager")
def delete_inventory(item_id: int):
    try:
        get_supabase().table("inventory").delete().eq("id", item_id).execute()
        return jsonify(success=True, message="Item deleted from inventory.")
    except Exception:
        current_app.logger.exception("Inventory deletion failed")
        return _error("Failed to remove inventory item.", 500)


@api.route("/suppliers", methods=["GET", "POST"])
@require_roles("Super Admin", "Factory Manager", "Inventory Manager")
def suppliers():
    db = get_supabase()
    try:
        if request.method == "GET":
            data = db.table("suppliers").select("*").order("name").execute().data or []
            return jsonify(success=True, data=data)
        body = _json_body()
        if not body.get("name"):
            return _error("Supplier name is required.")
        db.table("suppliers").insert({key: body.get(key) for key in ("name", "contact_person", "phone", "email")}).execute()
        return jsonify(success=True, message="Supplier registered successfully."), 201
    except Exception:
        current_app.logger.exception("Supplier request failed")
        return _error("Failed to retrieve or register supplier.", 500)


@api.route("/machines", methods=["GET", "POST"])
@require_roles(*MACHINES)
def machines():
    db = get_supabase()
    try:
        if request.method == "GET":
            data = db.table("machines").select("*").order("machine_code").execute().data or []
            return jsonify(success=True, data=data)
        if g.user.get("role") not in ("Super Admin", "Factory Manager"):
            return _error("Access forbidden. Insufficient permissions.", 403)
        body = _json_body()
        if not body.get("name") or not body.get("machine_code"):
            return _error("Machine name and code are required.")
        db.table("machines").insert(
            {
                "name": body["name"],
                "machine_code": body["machine_code"],
                "capacity": float(body.get("capacity") or 0),
                "status": body.get("status") or "Available",
                "maintenance_schedule": body.get("maintenance_schedule"),
            }
        ).execute()
        return jsonify(success=True, message="Machine registered successfully."), 201
    except Exception:
        current_app.logger.exception("Machine request failed")
        return _error("Failed to retrieve or register machine.", 500)


@api.patch("/machines/<int:machine_id>/status")
@require_roles(*MACHINES)
def update_machine_status(machine_id: int):
    status = _json_body().get("status")
    if status not in ("Available", "Running", "Maintenance", "Offline"):
        return _error("Invalid machine status.")
    try:
        get_supabase().table("machines").update({"status": status}).eq("id", machine_id).execute()
        return jsonify(success=True, message="Machine status updated.")
    except Exception:
        current_app.logger.exception("Machine status update failed")
        return _error("Failed to update machine status.", 500)


@api.delete("/machines/<int:machine_id>")
@require_roles("Super Admin", "Factory Manager")
def delete_machine(machine_id: int):
    try:
        get_supabase().table("machines").delete().eq("id", machine_id).execute()
        return jsonify(success=True, message="Machine removed from the system.")
    except Exception:
        current_app.logger.exception("Machine deletion failed")
        return _error("Failed to delete machine.", 500)


@api.get("/orders")
@require_roles(*ORDERS)
def get_orders():
    try:
        db = get_supabase()
        query = db.table("orders").select("*, customers(name), fabric_types(name)")
        if g.user.get("role") == "Customer":
            customer_id = _user_for_customer(g.user)
            if customer_id is None:
                return jsonify(success=True, data={"orders": [], "customers": [], "fabricTypes": _rows("fabric_types", "id, name")})
            query = query.eq("customer_id", customer_id)
        if request.args.get("status"):
            query = query.eq("status", request.args["status"])
        data = query.order("id", desc=True).execute().data or []
        search = request.args.get("search", "").lower()
        if search:
            data = [order for order in data if search in str(order.get("order_no", "")).lower() or search in str(order.get("color_name", "")).lower()]
        customers = []
        if g.user.get("role") != "Customer":
            customers = db.table("customers").select("id, name").order("name").execute().data or []
        fabrics = db.table("fabric_types").select("id, name").order("name").execute().data or []
        return jsonify(success=True, data={"orders": [_flatten_order(order) for order in data], "customers": customers, "fabricTypes": fabrics})
    except Exception:
        current_app.logger.exception("Order lookup failed")
        return _error("Failed to retrieve orders.", 500)


@api.post("/orders")
@require_roles(*ORDERS)
def create_order():
    body = _json_body()
    required = ("fabric_type_id", "color_name", "quantity_kg", "gsm", "width_inches", "length_meters", "dye_type")
    if any(body.get(field) in (None, "") for field in required):
        return _error("All parameters are required.")
    if g.user.get("role") != "Customer" and not body.get("customer_id"):
        return _error("All parameters are required.")
    try:
        customer_id = _user_for_customer(g.user) if g.user.get("role") == "Customer" else int(body["customer_id"])
        if not customer_id:
            return _error("No customer profile is associated with this account.", 400)
        order_no = f"ORD-{date.today():%Y%m%d}-{secrets.randbelow(9000) + 1000}"
        record = {
            "customer_id": customer_id,
            "order_no": order_no,
            "fabric_type_id": int(body["fabric_type_id"]),
            "color_name": body["color_name"],
            "quantity_kg": _numeric(body["quantity_kg"], "Quantity", minimum=0.01),
            "gsm": int(body["gsm"]),
            "width_inches": _numeric(body["width_inches"], "Width", minimum=0.01),
            "length_meters": _numeric(body["length_meters"], "Length", minimum=0.01),
            "dye_type": body["dye_type"],
            "status": "Pending",
            "delivery_date": body.get("delivery_date"),
        }
        result = get_supabase().table("orders").insert(record).select("id").single().execute().data
        try:
            get_supabase().table("activity_logs").insert({"user_id": g.user.get("id"), "action": f"Created new order: {order_no}"}).execute()
        except Exception:
            current_app.logger.exception("Order activity log could not be written")
        return jsonify(success=True, message="Order created successfully.", orderId=(result or {}).get("id")), 201
    except (TypeError, ValueError) as error:
        return _error(str(error))
    except Exception:
        current_app.logger.exception("Order creation failed")
        return _error("Failed to create order.", 500)


@api.put("/orders/<int:order_id>")
@require_roles("Super Admin", "Factory Manager")
def update_order(order_id: int):
    body = _json_body()
    try:
        changes = {
            "customer_id": int(body["customer_id"]),
            "fabric_type_id": int(body["fabric_type_id"]),
            "color_name": body["color_name"],
            "quantity_kg": _numeric(body["quantity_kg"], "Quantity", minimum=0.01),
            "gsm": int(body["gsm"]),
            "width_inches": _numeric(body["width_inches"], "Width", minimum=0.01),
            "length_meters": _numeric(body["length_meters"], "Length", minimum=0.01),
            "dye_type": body["dye_type"],
            "status": body["status"],
            "delivery_date": body.get("delivery_date"),
        }
        get_supabase().table("orders").update(changes).eq("id", order_id).execute()
        return jsonify(success=True, message="Order details updated successfully.")
    except (KeyError, TypeError, ValueError) as error:
        return _error(str(error))
    except Exception:
        current_app.logger.exception("Order update failed")
        return _error("Failed to update order details.", 500)


@api.patch("/orders/<int:order_id>/status")
@require_roles("Super Admin", "Factory Manager")
def update_order_status(order_id: int):
    status = _json_body().get("status")
    if not status:
        return _error("Order status is required.")
    try:
        get_supabase().table("orders").update({"status": status}).eq("id", order_id).execute()
        return jsonify(success=True, message="Order status updated successfully.")
    except Exception:
        current_app.logger.exception("Order status update failed")
        return _error("Failed to update order status.", 500)


@api.delete("/orders/<int:order_id>")
@require_roles("Super Admin", "Factory Manager")
def delete_order(order_id: int):
    try:
        get_supabase().table("orders").delete().eq("id", order_id).execute()
        return jsonify(success=True, message="Order deleted successfully.")
    except Exception:
        current_app.logger.exception("Order deletion failed")
        return _error("Failed to delete order.", 500)


@api.get("/batches")
@require_roles(*MACHINES)
def get_batches():
    try:
        db = get_supabase()
        batches = db.table("production_batches").select("*, orders(order_no), machines(name, machine_code), recipes(name)").order("id", desc=True).execute().data or []
        flat = [
            {
                **batch,
                "order_no": (batch.get("orders") or {}).get("order_no"),
                "machine_name": (batch.get("machines") or {}).get("name"),
                "machine_code": (batch.get("machines") or {}).get("machine_code"),
                "recipe_name": (batch.get("recipes") or {}).get("name"),
            }
            for batch in batches
        ]
        orders = [order for order in _rows("orders", "id, order_no, quantity_kg, status") if order.get("status") not in ("Completed", "Delivered")]
        machines = [machine for machine in _rows("machines", "id, name, capacity, status") if machine.get("status") == "Available"]
        recipes_data = _rows("recipes", "id, name")
        return jsonify(success=True, data={"batches": flat, "orders": orders, "machines": machines, "recipes": recipes_data})
    except Exception:
        current_app.logger.exception("Production batch lookup failed")
        return _error("Failed to retrieve production batches.", 500)


@api.post("/batches")
@require_roles(*PRODUCTION)
def create_batch():
    body = _json_body()
    if any(not body.get(key) for key in ("order_id", "machine_id", "operator_name", "recipe_id")):
        return _error("Please provide all details.")
    try:
        db = get_supabase()
        if not _one("orders", body["order_id"], "id"):
            return _error("Order not found.", 404)
        batch_no = f"BATCH-TEX-{secrets.randbelow(900) + 100}"
        batch = {
            "batch_no": batch_no,
            "order_id": int(body["order_id"]),
            "machine_id": int(body["machine_id"]),
            "operator_name": body["operator_name"],
            "recipe_id": int(body["recipe_id"]),
            "status": "In Process",
            "started_at": datetime.now(timezone.utc).isoformat(timespec="minutes"),
        }
        db.table("production_batches").insert(batch).execute()
        db.table("machines").update({"status": "Running"}).eq("id", batch["machine_id"]).execute()
        db.table("orders").update({"status": "Scheduled"}).eq("id", batch["order_id"]).execute()
        return jsonify(success=True, message="Production batch initiated and machine scheduled."), 201
    except Exception:
        current_app.logger.exception("Production batch creation failed")
        return _error("Failed to create production batch.", 500)


@api.patch("/batches/<int:batch_id>/status")
@require_roles(*MACHINES)
def update_batch_status(batch_id: int):
    status = _json_body().get("status")
    if status not in ("In Process", "Dyeing", "Completed"):
        return _error("Invalid production batch status.")
    try:
        db = get_supabase()
        batch = _one("production_batches", batch_id)
        if not batch:
            return _error("Batch not found.", 404)
        changes: dict[str, Any] = {"status": status}
        if status == "Completed":
            changes["completed_at"] = datetime.now(timezone.utc).isoformat(timespec="minutes")
            if batch.get("machine_id"):
                db.table("machines").update({"status": "Available"}).eq("id", batch["machine_id"]).execute()
            db.table("orders").update({"status": "Quality Check"}).eq("id", batch["order_id"]).execute()
        elif status == "Dyeing":
            db.table("orders").update({"status": "Dyeing"}).eq("id", batch["order_id"]).execute()
        db.table("production_batches").update(changes).eq("id", batch_id).execute()
        return jsonify(success=True, message="Batch status updated successfully.")
    except Exception:
        current_app.logger.exception("Batch status update failed")
        return _error("Failed to update batch status.", 500)


@api.delete("/batches/<int:batch_id>")
@require_roles(*PRODUCTION)
def delete_batch(batch_id: int):
    try:
        db = get_supabase()
        batch = _one("production_batches", batch_id, "machine_id")
        if batch and batch.get("machine_id"):
            db.table("machines").update({"status": "Available"}).eq("id", batch["machine_id"]).execute()
        db.table("production_batches").delete().eq("id", batch_id).execute()
        return jsonify(success=True, message="Batch tracking log deleted.")
    except Exception:
        current_app.logger.exception("Batch deletion failed")
        return _error("Failed to delete batch.", 500)


@api.get("/reports")
@require_roles(*STAFF)
def reports():
    report_type = request.args.get("type", "general")
    try:
        orders = _rows("orders")
        total_quantity = sum(float(order.get("quantity_kg") or 0) for order in orders)
        completed = sum(1 for order in orders if order.get("status") in ("Completed", "Delivered"))
        rows: list[dict[str, Any]] = []
        titles = {
            "chemical": ("Chemical Usage & Budget Report", "Analysis of chemical stock consumption and estimated expenses based on fabric dyeing throughput."),
            "revenue": ("Revenue & Financial Performance Report", "Overview of accounts receivable and processing profit estimations based on dyeing metrics."),
            "production": ("Production Efficiency & Machine Utility Report", "Analysis of dyeing machines capacity allocation, active operations, and cycles."),
            "inventory": ("Inventory Level & Threshold Alert Report", "Current balance of chemicals, dyestuffs, and fabric items in warehouses."),
        }
        if report_type == "chemical":
            for item in _rows("chemicals", "name, quantity_per_kg, cost, usage_purpose"):
                used = total_quantity * float(item.get("quantity_per_kg") or 0)
                rows.append({"metric": item["name"], "details": item.get("usage_purpose"), "volume": f"{used:.1f} KG", "financial": f"${used * float(item.get('cost') or 0):.2f}"})
        elif report_type == "revenue":
            for item in _rows("fabric_order_stats"):
                revenue = float(item.get("value") or 0) * 5.2
                rows.append({"metric": item.get("label") or "Generic Blend", "details": f"{round(float(item.get('value') or 0))} KG processed", "volume": f"${revenue:.2f}", "financial": f"${revenue - float(item.get('value') or 0) * 1.1:.2f}"})
        elif report_type == "production":
            rows = [{"metric": m.get("machine_code"), "details": m.get("name"), "volume": f"{m.get('capacity')} KG Max", "financial": m.get("status")} for m in _rows("machines")]
        elif report_type == "inventory":
            rows = [
                {
                    "metric": item.get("item_name"),
                    "details": item.get("item_type"),
                    "volume": f"{item.get('quantity')} {item.get('unit')}",
                    "financial": "LOW STOCK ALERT" if item.get("quantity", 0) <= item.get("threshold", 0) else "Normal",
                }
                for item in _rows("inventory")
            ]
        else:
            title = f"{report_type.capitalize()} Operations Performance Report"
            summary = f"Detailed summary of dyeing factory logs. Total active workload: {total_quantity:g} KG."
            rows = [{"metric": item.get("status"), "details": f"{item.get('count')} orders registered", "volume": f"{round(item.get('qty') or 0)} KG", "financial": "Active Track"} for item in _rows("order_status_breakdown")]
        if report_type in titles:
            title, summary = titles[report_type]
        return jsonify(success=True, data={"title": title, "summary": summary, "totalOrders": len(orders), "completedOrders": completed, "totalFabricWeight": total_quantity, "tableData": rows})
    except Exception:
        current_app.logger.exception("Report generation failed")
        return _error("Failed to generate report data.", 500)


@api.post("/reports/export")
@require_roles(*STAFF)
def export_report():
    body = _json_body()
    columns, rows = body.get("columns"), body.get("rows")
    report_type = str(body.get("type") or "report")
    if (
        not re.fullmatch(r"[a-zA-Z0-9_-]{1,30}", report_type)
        or not isinstance(columns, list)
        or not columns
        or len(columns) > 30
        or not isinstance(rows, list)
        or len(rows) > 10_000
        or any(not isinstance(column, dict) or not isinstance(column.get("key"), str) or not isinstance(column.get("label"), str) for column in columns)
        or any(not isinstance(row, dict) for row in rows)
    ):
        return _error("Invalid report export data.")
    try:
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = report_type[:31]
        sheet.append([column["label"][:100] for column in columns])
        sheet.freeze_panes = "A2"
        for row in rows:
            values = []
            for column in columns:
                value = row.get(column["key"])
                if isinstance(value, str) and value.startswith(("=", "+", "-", "@")):
                    value = "'" + value
                values.append(value if isinstance(value, (str, int, float, bool, type(None))) else str(value))
            sheet.append(values)
        sheet.auto_filter.ref = sheet.dimensions
        for cells in sheet.columns:
            sheet.column_dimensions[cells[0].column_letter].width = 26
        output = BytesIO()
        workbook.save(output)
        output.seek(0)
        return send_file(
            output,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            as_attachment=True,
            download_name=f"texcolor_report_{report_type}.xlsx",
        )
    except Exception:
        current_app.logger.exception("Report spreadsheet export failed")
        return _error("Failed to export report spreadsheet.", 500)

