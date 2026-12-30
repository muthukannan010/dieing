import logging
import os

from dotenv import load_dotenv
from flask import Flask, jsonify

from backend.api import api

load_dotenv()

app = Flask(__name__)
app.register_blueprint(api, url_prefix="/api")
app.logger.setLevel(logging.INFO)


@app.get("/api/health")
def health():
    return jsonify(success=True, service="dyetech-api")


@app.errorhandler(404)
def not_found(_error):
    return jsonify(success=False, message="Resource not found."), 404


@app.errorhandler(500)
def internal_error(error):
    app.logger.exception("Unhandled request error: %s", error)
    return jsonify(success=False, message="An unexpected server-side error occurred."), 500


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "5000")), debug=False)
