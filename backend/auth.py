from functools import wraps
from typing import Any, Callable

import jwt
from flask import g, jsonify, request
from werkzeug.wrappers import Response

from backend.config import get_jwt_secret

ROLES = (
    "Super Admin",
    "Factory Manager",
    "Production Supervisor",
    "Machine Operator",
    "Inventory Manager",
    "Customer",
)


def require_roles(*roles: str) -> Callable:
    def decorator(view: Callable) -> Callable:
        @wraps(view)
        def wrapped(*args: Any, **kwargs: Any) -> Response:
            token = request.cookies.get("token")
            authorization = request.headers.get("Authorization", "")
            if not token and authorization.lower().startswith("bearer "):
                token = authorization[7:].strip()
            if not token:
                return jsonify(success=False, message="Access denied. No token provided."), 401
            try:
                g.user = jwt.decode(token, get_jwt_secret(), algorithms=["HS256"])
            except jwt.PyJWTError:
                response = jsonify(success=False, message="Invalid or expired token.")
                response.delete_cookie("token")
                return response, 403
            except RuntimeError as error:
                return jsonify(success=False, message=str(error)), 500
            if roles and g.user.get("role") not in roles:
                return jsonify(success=False, message="Access forbidden. Insufficient permissions."), 403
            return view(*args, **kwargs)

        return wrapped

    return decorator
