import json
import os
import numpy as np
from typing import List
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sklearn.linear_model import Ridge

app = FastAPI(title="GATEQuest AI Prep Engine")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Load Question Database safely
DATA_PATH = os.path.join(os.path.dirname(__file__), "data", "questions.json")
QUESTIONS_DB = []

def load_questions():
    global QUESTIONS_DB
    if os.path.exists(DATA_PATH):
        with open(DATA_PATH, "r", encoding="utf-8") as f:
            QUESTIONS_DB = json.load(f)

load_questions()

# Train Ridge Regression Model for Rank Prediction
X_train = np.array([
    [0.98, 0.75, 0.95],
    [0.90, 0.85, 0.85],
    [0.80, 1.10, 0.70],
    [0.65, 1.40, 0.50],
    [0.40, 1.80, 0.30]
])
y_train = np.log(np.array([15, 85, 450, 2500, 12000]))

air_model = Ridge(alpha=1.0)
air_model.fit(X_train, y_train)

# Request Schemas
class SubmissionRequest(BaseModel):
    question_id: str
    selected_index: int
    time_taken_sec: int
    user_proficiency: float

class RevisionFetchRequest(BaseModel):
    revision_ids: List[str]

class UserPerformanceState(BaseModel):
    accuracy: float
    avg_time_ratio: float
    coverage_ratio: float

# API Routes

@app.get("/api/adaptive-question")
def get_adaptive_question(user_proficiency: float = 0.5):
    if not QUESTIONS_DB:
        raise HTTPException(status_code=500, detail="Question database empty")

    target_difficulty = min(0.95, max(0.1, user_proficiency + 0.10))
    sorted_questions = sorted(
        QUESTIONS_DB, 
        key=lambda q: abs(q["difficulty"] - target_difficulty)
    )
    selected = sorted_questions[0].copy()
    selected.pop("correctIndex", None)
    selected.pop("explanation", None)
    
    return {
        "question": selected,
        "target_difficulty": target_difficulty
    }

@app.post("/api/evaluate")
def evaluate_submission(sub: SubmissionRequest):
    question = next((q for q in QUESTIONS_DB if q["id"] == sub.question_id), None)
    if not question:
        raise HTTPException(status_code=404, detail="Question ID not found")

    is_correct = (question["correctIndex"] == sub.selected_index)
    ideal_time = question["ideal_time_sec"]
    time_ratio = sub.time_taken_sec / ideal_time

    if is_correct:
        performance_factor = max(0.5, 2.0 - time_ratio)
        delta = 0.05 * performance_factor
    else:
        delta = -0.04

    updated_proficiency = max(0.1, min(0.99, sub.user_proficiency + delta))
    xp_earned = int(20 * question["difficulty"] * (1.5 if is_correct else 0.1))
    needs_revision = (not is_correct) or (time_ratio > 1.4)

    return {
        "correct": is_correct,
        "explanation": question["explanation"],
        "updated_proficiency": round(updated_proficiency, 3),
        "xp_earned": xp_earned,
        "needs_revision": needs_revision,
        "time_analysis": "Optimal Speed" if time_ratio <= 1.0 else "Needs Speed Tuning"
    }

@app.post("/api/revision-items")
def get_revision_questions(req: RevisionFetchRequest):
    matched = [q for q in QUESTIONS_DB if q["id"] in req.revision_ids]
    sanitized = []
    for m in matched:
        item = m.copy()
        item.pop("correctIndex", None)
        item.pop("explanation", None)
        sanitized.append(item)
    return sanitized

@app.post("/api/predict-air")
def predict_rank(perf: UserPerformanceState):
    features = np.array([[perf.accuracy, perf.avg_time_ratio, perf.coverage_ratio]])
    predicted_log_air = air_model.predict(features)[0]
    predicted_air = int(np.exp(predicted_log_air))
    predicted_air = max(1, min(50000, predicted_air))
    
    return {
        "predicted_air": predicted_air,
        "is_top_100_ready": predicted_air <= 100
    }

@app.get("/api/health")
def health_check():
    return {"status": "ok"}

# Mount Static Files
PUBLIC_DIR = os.path.join(os.path.dirname(__file__), "public")
if os.path.exists(PUBLIC_DIR):
    app.mount("/", StaticFiles(directory=PUBLIC_DIR, html=True), name="public")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("server:app", host="0.0.0.0", port=8000, reload=True)