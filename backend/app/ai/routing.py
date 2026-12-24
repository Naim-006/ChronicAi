"""
Which information sources a chat message needs: clinical guidelines (RAG), the patient's own records
(MCP), both, or neither. The orchestrator consults only the sources chosen here.

The chat model decides (Gemini, or the local Ollama model per settings.LLM_PROVIDER), with one short JSON request. Greetings and thanks skip that request. If Gemini
cannot decide, words in the message decide instead, erring towards consulting a source.
"""
import logging
import re
from typing import Any, Dict, List, Literal, Sequence

from pydantic import BaseModel

from app.services.gemini_chat import GeminiChatError, generate_json, last_model

logger = logging.getLogger(__name__)

Workflow = Literal["general", "knowledge", "patient", "combined"]

# Seconds for the routing request. Routing must not take most of the time for the answer.
ROUTING_TIMEOUT = 15.0
# Earlier turns shown to the router, so that a follow-up such as "and mine?" is understood.
ROUTING_HISTORY = 4

ROUTING_PROMPT = """You route messages in ChronicAI, a health app for people with chronic conditions such as diabetes and hypertension.
Decide which information sources are needed to answer the user's LATEST message well. Earlier turns are context only.

- "patient_data": true if the answer depends on this user's own health records: their readings (glucose, blood pressure, HbA1c, weight, heart rate...), medicines, profile, allergies, conditions, trends, history, or what their uploaded documents (lab reports, prescriptions) say. Examples: "What was my last sugar reading?", "Is my blood pressure improving?", "Which medicines am I on?".
- "guidelines": true if the answer needs medical knowledge that should be grounded in clinical guidelines: targets, thresholds, ranges, diagnosis criteria, treatment or monitoring recommendations, lifestyle advice for a condition, facts about a disease or a medicine. Examples: "What is a normal fasting glucose?", "How much salt should someone with hypertension eat?".
- Both are true when the user's own data must be judged against medical knowledge: "Is my glucose within the recommended range?", "Should I worry about my blood pressure readings?".
- Both are false for greetings, thanks, small talk, questions about the app itself, and non-medical requests.

Return only JSON: {"guidelines": true|false, "patient_data": true|false}"""

_SMALL_TALK = re.compile(
    r"^\s*(hi|hello|hey|hiya|yo|thanks|thank you|thank u|thx|ok|okay|cool|great|bye|goodbye|see you|"
    r"good (morning|afternoon|evening|night)|how are you|who are you|what can you do)"
    r"( (there|so much|very much|again|chronicai|assistant))?[\s!.?,]*$",
    re.IGNORECASE,
)
_FIRST_PERSON = re.compile(r"\b(i|i'm|im|i've|ive|i'd|me|my|mine|myself|am i|do i)\b", re.IGNORECASE)
_HEALTH = re.compile(
    r"\b(glucose|sugar|diabet\w*|a1c|hba1c|insulin|blood pressure|bp|hypertens\w*|systolic|diastolic|"
    r"cholesterol|lipid\w*|medic\w*|drug\w*|dose\w*|dosage|tablet\w*|pill\w*|metformin|statin\w*|kidney\w*|"
    r"heart|cardi\w*|weight|bmi|diet|eat\w*|food|salt|sodium|exercise|symptom\w*|pain|reading\w*|level\w*|"
    r"treat\w*|target\w*|range|normal|allerg\w*|condition\w*|health|spo2|oxygen|pulse|temperature|fever)\b",
    re.IGNORECASE,
)


class Route(BaseModel):
    workflow: Workflow
    guidelines: bool
    patient_data: bool
    decided_by: Literal["small_talk", "gemini", "ollama", "keywords"]


def route_for(guidelines: bool, patient_data: bool, decided_by: str) -> Route:
    workflow: Workflow = (
        "combined" if guidelines and patient_data
        else "knowledge" if guidelines
        else "patient" if patient_data
        else "general"
    )
    return Route(workflow=workflow, guidelines=guidelines, patient_data=patient_data, decided_by=decided_by)


async def choose_route(question: str, history: Sequence[Dict[str, Any]] = ()) -> Route:
    """The sources for `question`. Never raises: a failure falls back to keywords."""
    if _SMALL_TALK.match(question):
        return route_for(False, False, "small_talk")
    contents: List[Dict[str, Any]] = [*list(history)[-ROUTING_HISTORY:], {"role": "user", "parts": [{"text": question}]}]
    try:
        decision = await generate_json(ROUTING_PROMPT, contents, timeout=ROUTING_TIMEOUT, task="routing")
        guidelines, patient_data = decision.get("guidelines"), decision.get("patient_data")
        if isinstance(guidelines, bool) and isinstance(patient_data, bool):
            return route_for(guidelines, patient_data, "ollama" if (last_model() or "").startswith("ollama:") else "gemini")
        logger.warning("Routing answer was not two booleans; using keywords")
    except GeminiChatError:
        logger.warning("Routing request failed; using keywords")
    return keyword_route(question)


def keyword_route(question: str) -> Route:
    """
    The fallback. Any health word means guidelines may help; with a first-person word, the user's
    records may matter too. Consulting a source needlessly costs time; missing one costs accuracy.
    """
    health = bool(_HEALTH.search(question))
    return route_for(health, health and bool(_FIRST_PERSON.search(question)), "keywords")
