"""What the MCP health tools return. The descriptions are sent to the model as part of each tool's schema."""
from datetime import date, datetime
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field

GlucoseContext = Literal["fasting", "postprandial", "resting", "random", "bedtime"]
MedicationStatus = Literal["active", "upcoming", "completed", "discontinued", "needs_confirmation"]
TrendMetric = Literal["glucose", "blood_pressure", "hba1c", "weight", "heart_rate", "spo2", "temperature"]
Direction = Literal["rising", "falling", "stable", "not_enough_data"]


class Allergy(BaseModel):
    substance: str
    reaction: Optional[str] = None
    severity: Optional[str] = None


class Condition(BaseModel):
    name: str
    status: Optional[str] = None
    diagnosed_date: Optional[str] = None


class PatientProfile(BaseModel):
    full_name: str
    age_years: Optional[int] = None
    sex: Optional[str] = None
    blood_group: Optional[str] = None
    height_cm: Optional[float] = None
    weight_kg: Optional[float] = Field(None, description="As entered in the profile. get_health_trends has logged weights")
    allergies: List[Allergy] = Field(default_factory=list, description="Empty means none recorded, not 'no allergies'")
    chronic_conditions: List[Condition] = Field(default_factory=list, description="Empty means none recorded")


class PatientProfileResult(BaseModel):
    found: bool = Field(..., description="False if the patient has not created a profile yet")
    profile: Optional[PatientProfile] = None


class Reading(BaseModel):
    unit: str
    recorded_at: datetime
    source: Literal["manual", "document"] = Field(..., description="Typed in by the patient, or read from a document")
    flagged_abnormal: Optional[bool] = Field(
        None, description="Null means nobody assessed the reading. It does not mean normal"
    )
    reference_low: Optional[float] = None
    reference_high: Optional[float] = None
    notes: Optional[str] = Field(None, description="Free text, such as the name of the test on a report")


class GlucoseReading(Reading):
    value: float
    context: Optional[GlucoseContext] = Field(
        None, description="As chosen by the patient. 'resting' is the form's default, so it says little"
    )


class BloodPressureReading(Reading):
    systolic: Optional[float] = None
    diastolic: Optional[float] = None
    complete: bool = Field(..., description="False if only one of the two values was recorded")


class GlucoseReadingsResult(BaseModel):
    readings: List[GlucoseReading] = Field(..., description="Newest first. HbA1c is not included")
    has_more: bool = Field(..., description="True if older readings were left out because of the limit")


class BloodPressureResult(BaseModel):
    readings: List[BloodPressureReading] = Field(..., description="Newest first")
    has_more: bool = Field(..., description="True if older readings were left out because of the limit")


class Medication(BaseModel):
    name: str
    generic_name: Optional[str] = None
    strength: Optional[str] = None
    dosage: str
    frequency: str
    route: Optional[str] = None
    instructions: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    past_end_date: bool = Field(..., description="True if the course should have ended, whatever its status says")
    prescribing_doctor: Optional[str] = None
    related_condition: Optional[str] = None
    status: MedicationStatus


class MedicationsResult(BaseModel):
    medications: List[Medication]
    awaiting_confirmation: List[Medication] = Field(
        ..., description="New prescriptions the patient has not confirmed. Do not assume they are being taken"
    )


class TrendPoint(BaseModel):
    value: float
    recorded_at: datetime


class TrendSeries(BaseModel):
    """Readings that can be compared with each other: same measurement, unit and glucose context."""

    measurement: str = Field(..., description="Such as 'systolic', 'diastolic' or 'glucose'")
    unit: str
    context: Optional[GlucoseContext] = None
    count: int
    first: TrendPoint
    latest: TrendPoint
    average: float
    minimum: float
    maximum: float
    change: float = Field(..., description="Latest value minus first value")
    direction: Direction = Field(
        ..., description="Direction of a line fitted through all readings. It does not say better or worse"
    )
    stable_within_percent: float = Field(
        ..., description="The line must move by more than this share of the average to count as rising or falling"
    )


class HealthTrendsResult(BaseModel):
    metric: TrendMetric
    period_start: datetime
    period_end: datetime
    series: List[TrendSeries] = Field(..., description="Empty if there are no readings in the period")
    complete: bool = Field(..., description="False if there were too many readings, so the oldest are left out")


class LatestReading(BaseModel):
    metric: TrendMetric
    value: Optional[float] = Field(None, description="Null for blood pressure, which uses systolic and diastolic")
    systolic: Optional[float] = None
    diastolic: Optional[float] = None
    unit: str
    recorded_at: datetime


class HealthSummaryResult(BaseModel):
    period_days: int
    profile: Optional[PatientProfile] = None
    latest_readings: List[LatestReading] = Field(
        default_factory=list, description="The newest reading of each kind, even if older than the period"
    )
    trends: List[TrendSeries] = Field(default_factory=list, description="Within the period")
    trends_complete: bool = Field(True, description="False if there were too many readings, so the oldest are left out")
    medications: Optional[MedicationsResult] = None
    doses_logged: Optional[Dict[str, int]] = Field(
        None,
        description="Doses the patient logged in the period, by status. The app does not record missed doses, "
        "so this cannot show how well the medicine is taken",
    )
    missing_data: List[str] = Field(default_factory=list, description="Kinds of data with nothing recorded")
    unavailable_sections: List[str] = Field(
        default_factory=list, description="Could not be loaded just now. Do not treat these as 'no data'"
    )


class DocumentMatch(BaseModel):
    document_id: Optional[str] = None
    category: Optional[str] = Field(None, description="Kind of document, such as lab_report, if recorded")
    text: str = Field(..., description="The matching passage, as extracted from the patient's uploaded document")
    similarity: float = Field(..., description="0 to 1; higher is closer to the query")


class DocumentSearchResult(BaseModel):
    matches: List[DocumentMatch] = Field(..., description="Best first. Empty if no passage is close enough")
