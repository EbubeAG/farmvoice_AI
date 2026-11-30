
import os
import sqlite3
import uuid
from datetime import datetime
from pathlib import Path

from flask import Flask, jsonify, request, render_template
from werkzeug.utils import secure_filename
from PIL import Image, ImageStat, UnidentifiedImageError

app = Flask(__name__)

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = BASE_DIR / "uploads"
DATABASE = BASE_DIR / "farmvoice.db"

UPLOAD_DIR.mkdir(exist_ok=True)

app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024

MODEL_REPO = "JK-TK/PlantDiseaseDetection"
MODEL_FILENAME = "PlantDiseaseDetection.pt"

crop_model = None
model_error = None

ALLOWED_EXTENSIONS = {"jpg", "jpeg", "png", "webp"}


def db():
    connection = sqlite3.connect(DATABASE)
    connection.row_factory = sqlite3.Row
    return connection


def initialize_database():
    with db() as con:
        con.executescript("""
        CREATE TABLE IF NOT EXISTS inventory (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            quantity REAL NOT NULL DEFAULT 0,
            unit TEXT DEFAULT 'kg',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS harvest (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            crop TEXT NOT NULL,
            quantity REAL NOT NULL,
            unit TEXT DEFAULT 'kg',
            harvest_date TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS sales (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            item TEXT NOT NULL,
            quantity REAL NOT NULL,
            amount REAL NOT NULL,
            sale_date TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS expenses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            description TEXT NOT NULL,
            amount REAL NOT NULL,
            expense_date TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS reminders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            reminder_date TEXT,
            completed INTEGER DEFAULT 0
        );
        """)


initialize_database()


def get_crop_model():
    global crop_model, model_error

    if crop_model is not None:
        return crop_model

    try:
        from huggingface_hub import hf_hub_download
        from ultralytics import YOLO

        token = os.environ.get("HF_TOKEN")

        model_path = hf_hub_download(
            repo_id=MODEL_REPO,
            filename=MODEL_FILENAME,
            token=token,
        )

        crop_model = YOLO(model_path)
        model_error = None
        return crop_model

    except Exception as error:
        model_error = str(error)
        app.logger.exception("Crop model could not be loaded")
        return None


def normalize_crop(value):
    value = value.lower().strip()

    aliases = {
        "maize": "corn",
        "corn": "corn",
        "cassava": "cassava",
        "tomato": "tomato",
    }

    return aliases.get(value)


def allowed_file(filename):
    return (
        "." in filename
        and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS
    )


def dashboard_data():
    with db() as con:
        inventory_count = con.execute(
            "SELECT COUNT(*) FROM inventory"
        ).fetchone()[0]

        harvest_count = con.execute(
            "SELECT COUNT(*) FROM harvest"
        ).fetchone()[0]

        sales_total = con.execute(
            "SELECT COALESCE(SUM(amount), 0) FROM sales"
        ).fetchone()[0]

        expenses_total = con.execute(
            "SELECT COALESCE(SUM(amount), 0) FROM expenses"
        ).fetchone()[0]

        reminders_count = con.execute(
            "SELECT COUNT(*) FROM reminders WHERE completed=0"
        ).fetchone()[0]

    return {
        "inventory_items": inventory_count,
        "harvest_records": harvest_count,
        "sales_total": sales_total,
        "expenses_total": expenses_total,
        "profit": sales_total - expenses_total,
        "pending_reminders": reminders_count,
    }


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/api/health")
def health():
    return jsonify({
        "status": "online",
        "application": "FarmVoice AI",
        "model_loaded": crop_model is not None,
        "model_error": model_error,
    })


@app.route("/api/dashboard")
def dashboard():
    return jsonify(dashboard_data())


@app.route("/api/inventory", methods=["GET", "POST"])
def inventory():
    if request.method == "POST":
        data = request.get_json(silent=True) or {}

        name = str(data.get("name", "")).strip()
        unit = str(data.get("unit", "kg")).strip()

        try:
            quantity = float(data.get("quantity", 0))
        except (TypeError, ValueError):
            return jsonify({"error": "Invalid quantity"}), 400

        if not name or quantity < 0:
            return jsonify({"error": "Enter a valid item and quantity"}), 400

        with db() as con:
            con.execute(
                "INSERT INTO inventory (name, quantity, unit) VALUES (?, ?, ?)",
                (name, quantity, unit)
            )

        return jsonify({"message": "Inventory item saved"}), 201

    with db() as con:
        rows = con.execute(
            "SELECT * FROM inventory ORDER BY id DESC"
        ).fetchall()

    return jsonify([dict(row) for row in rows])


@app.route("/api/inventory/<int:item_id>", methods=["DELETE", "PUT"])
def inventory_item(item_id):
    with db() as con:
        if request.method == "DELETE":
            con.execute("DELETE FROM inventory WHERE id=?", (item_id,))
            return jsonify({"message": "Inventory item deleted"})

        data = request.get_json(silent=True) or {}

        try:
            quantity = float(data.get("quantity", 0))
        except (TypeError, ValueError):
            return jsonify({"error": "Invalid quantity"}), 400

        con.execute(
            "UPDATE inventory SET quantity=? WHERE id=?",
            (quantity, item_id)
        )

    return jsonify({"message": "Inventory updated"})


@app.route("/api/harvest", methods=["GET", "POST"])
def harvest():
    if request.method == "POST":
        data = request.get_json(silent=True) or {}

        crop = str(data.get("crop", "")).strip()

        try:
            quantity = float(data.get("quantity", 0))
        except (TypeError, ValueError):
            return jsonify({"error": "Invalid quantity"}), 400

        unit = str(data.get("unit", "kg")).strip()

        if not crop or quantity <= 0:
            return jsonify({"error": "Enter valid harvest details"}), 400

        with db() as con:
            con.execute(
                "INSERT INTO harvest (crop, quantity, unit) VALUES (?, ?, ?)",
                (crop, quantity, unit)
            )

        return jsonify({"message": "Harvest saved"}), 201

    with db() as con:
        rows = con.execute(
            "SELECT * FROM harvest ORDER BY id DESC"
        ).fetchall()

    return jsonify([dict(row) for row in rows])


@app.route("/api/harvest/<int:item_id>", methods=["DELETE"])
def delete_harvest(item_id):
    with db() as con:
        con.execute("DELETE FROM harvest WHERE id=?", (item_id,))

    return jsonify({"message": "Harvest record deleted"})


@app.route("/api/sales", methods=["GET", "POST"])
def sales():
    if request.method == "POST":
        data = request.get_json(silent=True) or {}

        item = str(data.get("item", "")).strip()

        try:
            quantity = float(data.get("quantity", 0))
            amount = float(data.get("amount", 0))
        except (TypeError, ValueError):
            return jsonify({"error": "Invalid sales figures"}), 400

        if not item or quantity <= 0 or amount < 0:
            return jsonify({"error": "Enter valid sales details"}), 400

        with db() as con:
            con.execute(
                "INSERT INTO sales (item, quantity, amount) VALUES (?, ?, ?)",
                (item, quantity, amount)
            )

        return jsonify({"message": "Sale recorded"}), 201

    with db() as con:
        rows = con.execute(
            "SELECT * FROM sales ORDER BY id DESC"
        ).fetchall()

    return jsonify([dict(row) for row in rows])


@app.route("/api/sales/<int:item_id>", methods=["DELETE"])
def delete_sale(item_id):
    with db() as con:
        con.execute("DELETE FROM sales WHERE id=?", (item_id,))

    return jsonify({"message": "Sale deleted"})


@app.route("/api/expenses", methods=["GET", "POST"])
def expenses():
    if request.method == "POST":
        data = request.get_json(silent=True) or {}

        description = str(data.get("description", "")).strip()

        try:
            amount = float(data.get("amount", 0))
        except (TypeError, ValueError):
            return jsonify({"error": "Invalid amount"}), 400

        if not description or amount <= 0:
            return jsonify({"error": "Enter valid expense details"}), 400

        with db() as con:
            con.execute(
                "INSERT INTO expenses (description, amount) VALUES (?, ?)",
                (description, amount)
            )

        return jsonify({"message": "Expense saved"}), 201

    with db() as con:
        rows = con.execute(
            "SELECT * FROM expenses ORDER BY id DESC"
        ).fetchall()

    return jsonify([dict(row) for row in rows])


@app.route("/api/expenses/<int:item_id>", methods=["DELETE"])
def delete_expense(item_id):
    with db() as con:
        con.execute("DELETE FROM expenses WHERE id=?", (item_id,))

    return jsonify({"message": "Expense deleted"})


@app.route("/api/reminders", methods=["GET", "POST"])
def reminders():
    if request.method == "POST":
        data = request.get_json(silent=True) or {}

        title = str(data.get("title", "")).strip()
        reminder_date = str(data.get("date", "")).strip()

        if not title:
            return jsonify({"error": "Reminder title is required"}), 400

        with db() as con:
            con.execute(
                "INSERT INTO reminders (title, reminder_date) VALUES (?, ?)",
                (title, reminder_date)
            )

        return jsonify({"message": "Reminder saved"}), 201

    with db() as con:
        rows = con.execute(
            "SELECT * FROM reminders ORDER BY id DESC"
        ).fetchall()

    return jsonify([dict(row) for row in rows])


@app.route("/api/reminders/<int:item_id>", methods=["DELETE", "PUT"])
def reminder_item(item_id):
    with db() as con:
        if request.method == "DELETE":
            con.execute("DELETE FROM reminders WHERE id=?", (item_id,))
            return jsonify({"message": "Reminder deleted"})

        data = request.get_json(silent=True) or {}
        completed = 1 if data.get("completed") else 0

        con.execute(
            "UPDATE reminders SET completed=? WHERE id=?",
            (completed, item_id)
        )

    return jsonify({"message": "Reminder updated"})


@app.route("/api/analyze", methods=["POST"])
def analyze_crop():
    if "image" not in request.files:
        return jsonify({"error": "Please provide a crop photograph"}), 400

    image_file = request.files["image"]
    crop_name = normalize_crop(request.form.get("crop", ""))

    if not crop_name:
        return jsonify({
            "error": "Enter maize, cassava or tomato as the crop name"
        }), 400

    if not image_file.filename or not allowed_file(image_file.filename):
        return jsonify({"error": "Upload a JPG, PNG or WEBP image"}), 400

    filename = secure_filename(image_file.filename)
    unique_name = f"{uuid.uuid4().hex}_{filename}"
    image_path = UPLOAD_DIR / unique_name

    try:
        image_file.save(image_path)

        with Image.open(image_path) as image:
            image.verify()

        with Image.open(image_path) as image:
            image = image.convert("RGB")

            if image.width < 200 or image.height < 200:
                return jsonify({
                    "error": "Image is too small. Please use a clearer photograph."
                }), 400

            brightness = sum(ImageStat.Stat(image).mean) / 3

            if brightness < 25:
                return jsonify({
                    "error": "The photograph is too dark. Try taking it in better light."
                }), 400

        model = get_crop_model()

        if model is None:
            return jsonify({
                "error": "The AI model is currently unavailable. Please try again later."
            }), 503

        results = model.predict(
            source=str(image_path),
            imgsz=640,
            verbose=False
        )

        result = results[0]
        names = result.names

        if result.probs is not None:
            index = int(result.probs.top1)
            confidence = float(result.probs.top1conf)
            predicted = str(names[index])
        elif result.boxes is not None and len(result.boxes) > 0:
            best = int(result.boxes.conf.argmax())
            index = int(result.boxes.cls[best])
            confidence = float(result.boxes.conf[best])
            predicted = str(names[index])
        else:
            return jsonify({
                "error": "No reliable crop result was found. Try another photograph."
            }), 422

        predicted_lower = predicted.lower().replace("_", " ").replace("-", " ")

        aliases = {
            "maize": ("maize", "corn"),
            "cassava": ("cassava",),
            "tomato": ("tomato",),
        }

        if not any(alias in predicted_lower for alias in aliases[crop_name]):
            return jsonify({
                "status": "crop_mismatch",
                "message": "The AI result does not appear to match the crop you selected.",
                "prediction": predicted,
                "confidence": round(confidence * 100, 2)
            }), 200

        if confidence < 0.45:
            return jsonify({
                "status": "uncertain",
                "prediction": predicted,
                "confidence": round(confidence * 100, 2),
                "message": "The AI is not confident enough to provide a useful suggestion. Please try a clearer photograph."
            }), 200

        healthy = "healthy" in predicted_lower

        return jsonify({
            "status": "success",
            "crop": crop_name,
            "prediction": predicted,
            "confidence": round(confidence * 100, 2),
            "condition": "No disease pattern detected by the model" if healthy else "Possible crop condition detected",
            "message": "This is a preliminary AI suggestion, not a confirmed diagnosis. Please consult an agricultural extension officer."
        })

    except (UnidentifiedImageError, OSError):
        return jsonify({"error": "The uploaded file is not a valid image"}), 400

    except Exception:
        app.logger.exception("Crop analysis failed")
        return jsonify({"error": "Crop analysis failed. Please try again."}), 500

    finally:
        try:
            if image_path.exists():
                image_path.unlink()
        except OSError:
            pass


@app.errorhandler(413)
def file_too_large(error):
    return jsonify({"error": "Image must be smaller than 10 MB"}), 413


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
