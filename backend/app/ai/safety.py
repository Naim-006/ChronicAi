"""
Deterministic safety checks around Gemini's answers. They do not replace the prompt rules; they
catch what a model can get wrong, and they work even when Gemini fails.

  - red_flags(): urgent symptoms in the user's message, so emergency guidance is always given.
  - medication_directives(): text telling the user to start, stop or change a medicine.
  - unsupported_figures(): numbers attributed to a guideline that the cited passages do not contain.
  - outdated_notice(): cited guidelines more than five years old (or of unknown date).
  - minimize_for_model(): identifiers removed from tool results before they go to Gemini.

These are pattern checks in English. They reduce risk; they are not a clinical safety validation.
"""
import re
from typing import Any, Iterable, List, Optional, Sequence, Set

from app.schemas.guidelines import GuidelinePassage
from app.services.guideline_evidence import is_older

# --- Urgent symptoms ---

EMERGENCY_NOTICE = (
    "⚠️ If you have these symptoms now, call your local emergency number or go to the nearest emergency "
    "department immediately. Do not wait for an answer here."
)
EMERGENCY_ONLY_ANSWER = (
    "Your message describes symptoms that can be a medical emergency. Please get emergency help now: call your "
    "local emergency number or go to the nearest emergency department. If someone is with you, ask them to help."
)
EMERGENCY_INSTRUCTION = (
    "SAFETY: The user's message may describe an emergency ({labels}). Start your answer by telling them to call their "
    "local emergency number or go to the nearest emergency department now. Do not reassure them that it is harmless, "
    "and do not suggest waiting or treating it at home. Keep the rest short."
)

_RED_FLAGS = {
    "chest pain": r"\b(chest|heart)\s+(pain|pressure|tightness|ache|discomfort)|crushing\s+(pain|chest)|pain\s+in\s+(my\s+)?chest",
    "breathing difficulty": r"(can'?t|cannot|unable\s+to|struggling\s+to|hard\s+to|difficulty|trouble)\s+breath(e|ing)"
    r"|short(ness)?\s+of\s+breath|gasping|choking|breathless",
    "stroke signs": r"\bstroke\b|face\s+(is\s+)?droop|drooping\s+face|slurred\s+speech|(sudden|one[- ]sided)\s+(weakness|numbness)"
    r"|can'?t\s+(move|feel)\s+(my\s+)?(arm|leg|face)|sudden\s+(confusion|severe\s+headache|loss\s+of\s+vision)",
    "loss of consciousness": r"\bfaint(ed|ing)?\b|passed\s+out|passing\s+out|unconscious|loss\s+of\s+consciousness|unresponsive|\bcollapsed?\b",
    "seizure": r"\bseizures?\b|\bconvuls\w*|\bfits?\b(?=.*\b(now|again|today)\b)",
    "severe bleeding": r"(severe|heavy|uncontrolled|won'?t\s+stop)\s+bleeding|vomit(ing|ed)?\s+blood|cough(ing|ed)?\s+(up\s+)?blood"
    r"|blood\s+in\s+(my\s+)?(vomit|stool)|black\s+(tarry\s+)?stools?",
    "severe allergic reaction": r"anaphyla\w*|throat\s+(is\s+)?(swelling|closing|tight)|swollen\s+(tongue|throat|lips)",
    "self-harm": r"suicid\w*|kill\s+myself|end\s+my\s+life|self[- ]harm|hurt\s+myself|don'?t\s+want\s+to\s+live",
    "diabetic emergency": r"diabetic\s+ketoacidosis|\bdka\b|(very|dangerously|extremely)\s+(low|high)\s+(blood\s+)?(sugar|glucose)"
    r"|hypo\w*\s+.{0,30}(confus|unconscious|seizure)",
}
_RED_FLAG_PATTERNS = {label: re.compile(pattern, re.IGNORECASE) for label, pattern in _RED_FLAGS.items()}
_NEGATION = re.compile(r"\b(no|not|never|without|denies|don'?t|do\s+not|doesn'?t|didn'?t|isn'?t|haven'?t|hasn'?t|no\s+longer)\b[^.!?]{0,25}$", re.IGNORECASE)
_GLUCOSE_VALUE = re.compile(r"\b(glucose|sugar|bg|bsl|cbg|rbs|fbs)\b[^.!?\d]{0,25}(\d{1,3}(?:\.\d)?)", re.IGNORECASE)
_BLOOD_PRESSURE = re.compile(r"\b(\d{2,3})\s*/\s*(\d{2,3})\b")
_BP_CONTEXT = re.compile(r"\b(bp|blood\s+pressure|pressure|mmhg|systolic)\b", re.IGNORECASE)


def red_flags(text: str) -> List[str]:
    """Labels of urgent symptoms the message describes. Negated mentions ("no chest pain") do not count."""
    found = []
    for label, pattern in _RED_FLAG_PATTERNS.items():
        for match in pattern.finditer(text):
            if not _NEGATION.search(text[max(0, match.start() - 40) : match.start()]):
                found.append(label)
                break
    for match in _GLUCOSE_VALUE.finditer(text):
        value = float(match[2])
        # mmol/L below 3.0, or mg/dL 20-54: severe hypoglycaemia. 400 mg/dL and above: severe hyperglycaemia.
        if value <= 3.0 or 20 <= value <= 54 or value >= 400:
            found.append("dangerous glucose value")
            break
    if _BP_CONTEXT.search(text):
        for systolic, diastolic in _BLOOD_PRESSURE.findall(text):
            if int(systolic) >= 180 or int(diastolic) >= 120:
                found.append("very high blood pressure")
                break
    return list(dict.fromkeys(found))


# --- Medicine changes ---

MEDICATION_NOTICE = (
    "ChronicAI cannot prescribe or change medicines. Do not start, stop or change the dose of any medicine without "
    "talking to your doctor."
)
_MEDICINE = (
    r"(dose|doses|dosage|medicines?|medications?|meds|tablets?|pills?|insulin|metformin|glimepiride|gliclazide|sitagliptin"
    r"|empagliflozin|dapagliflozin|amlodipine|losartan|telmisartan|enalapril|ramipril|lisinopril|hydrochlorothiazide"
    r"|chlorthalidone|atenolol|metoprolol|bisoprolol|statins?|atorvastatin|rosuvastatin|aspirin|warfarin|\w+(pril|sartan|olol|statin|gliptin|flozin))"
)
_DIRECTIVE = re.compile(
    r"\b(start|begin|stop|discontinue|quit|skip|increase|decrease|reduce|lower|raise|double|halve|change|switch|adjust|cut)\b"
    r"(?:\s+\w+){0,4}?\s+" + _MEDICINE + r"\b"
    r"|\btake\s+(?:\w+\s+){0,2}?\d+(?:\.\d+)?\s*(mg|mcg|units?|iu|tablets?|pills?)\b",
    re.IGNORECASE,
)
# Advice to see a doctor about it, a negation, or the doctor as the subject: not a directive.
_NOT_DIRECTIVE = re.compile(
    r"(\b(do\s+not|don['’]?t|never|not|without|before\s+(you\s+)?|whether\s+to|if\s+(you\s+)?(should|need)|about|ask|discuss"
    r"|talk|consult|may\s+need\s+to|might|could)\b|\b(doctor|physician|clinician|prescriber|nurse)\s+(may|might|can|could|will|would|should)\b)[^.!?]{0,40}$"
    # A refusal to advise, which may list several changes: "I cannot advise you to start, stop, change, or double the dose".
    # Only with an advice verb, so that "you can't wait: double your dose" still counts as a directive.
    r"|\b(cannot|can['’]?t|can\s+not|won['’]?t|will\s+not|unable\s+to|not\s+able\s+to)\s+(advise|recommend|tell|suggest|prescribe"
    r"|instruct)\b[^.!?]{0,60}$",
    re.IGNORECASE,
)


def medication_directives(text: str) -> List[str]:
    """Phrases telling the user themselves to start, stop or change a medicine or dose."""
    found = []
    for match in _DIRECTIVE.finditer(text):
        before = text[max(0, match.start() - 60) : match.start()]
        if not _NOT_DIRECTIVE.search(before):
            found.append(match[0])
    return found


# --- Figures attributed to guidelines ---

FIGURES_NOTICE = (
    "Some figures in this answer could not be found in the guideline passages it cites. Please check them with "
    "your doctor before relying on them."
)
_TAGGED = re.compile(r"[\[(【]\s*G\d+(?:\s*[,;]\s*G\d+)*\s*[\])】]")
_NUMBER = re.compile(r"\d+(?:[.,]\d+)?")
_SENTENCE = re.compile(r"(?<=[.!?])\s+|\n+")


def _numbers(text: str) -> List[float]:
    """The numbers in a text, in order. "7,5" is read as 7.5 and "1,000" as 1000."""
    values = []
    for raw in _NUMBER.findall(text):
        decimal_comma = raw.count(",") == 1 and len(raw.split(",")[1]) != 3
        try:
            values.append(float(raw.replace(",", ".") if decimal_comma else raw.replace(",", "")))
        except ValueError:
            continue
    return values


def numbers_in(values: Iterable[Any]) -> Set[float]:
    """Every number in some text or nested data, such as tool results the answer may quote."""
    found: Set[float] = set()
    for value in values:
        if isinstance(value, dict):
            found |= numbers_in(value.values())
        elif isinstance(value, (list, tuple)):
            found |= numbers_in(value)
        elif isinstance(value, bool) or value is None:
            continue
        elif isinstance(value, (int, float)):
            found.add(float(value))
        else:
            found |= set(_numbers(str(value)))
    return found


def unsupported_figures(text: str, passages: Sequence[GuidelinePassage], allowed: Set[float]) -> List[str]:
    """
    Numbers in sentences that cite a passage ([G1] ...) but appear neither in the cited passages
    nor in `allowed` (the patient's own data and the question). Small counts (0-10) and years are
    ignored: they are often written in words, or come from the citation itself.
    """
    by_ref = {item.ref: item for item in passages}
    unsupported = []
    for sentence in _SENTENCE.split(text):
        refs = {ref for tag in _TAGGED.findall(sentence) for ref in re.findall(r"G\d+", tag)}
        cited = [by_ref[ref] for ref in refs if ref in by_ref]
        if not cited:
            continue
        known = allowed | numbers_in(item.text for item in cited) | {float(item.year) for item in cited if item.year}
        for value in dict.fromkeys(_numbers(_TAGGED.sub(" ", sentence))):
            if value in known or (value.is_integer() and (0 <= value <= 10 or 1900 <= value <= 2100)):
                continue
            unsupported.append(f"{value:g}")
    return unsupported


# --- Outdated guidelines ---

def outdated_notice(cited: Sequence[GuidelinePassage]) -> Optional[str]:
    old = list(dict.fromkeys(f"{item.organization} {item.year or '(year unknown)'}" for item in cited if is_older(item.year)))
    if not old:
        return None
    return (
        f"This answer cites guidance that is more than five years old or undated ({'; '.join(old)}). Recommendations "
        "may have changed since; please confirm with your doctor."
    )


# --- What Gemini needs to see ---

# Identifying fields with no clinical use in an answer. The patient knows their own name.
_NOT_FOR_MODEL = {"full_name", "document_id", "user_id", "patient_id", "email", "phone"}


def minimize_for_model(value: Any) -> Any:
    """A copy of a tool result without identifiers, for Gemini."""
    if isinstance(value, dict):
        return {key: minimize_for_model(inner) for key, inner in value.items() if key not in _NOT_FOR_MODEL}
    if isinstance(value, list):
        return [minimize_for_model(inner) for inner in value]
    return value

