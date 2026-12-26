package com.chronicai.nativeapp.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class UserSession(
    val accessToken: String,
    val refreshToken: String,
    val userId: String,
    val email: String,
)

@Serializable
data class AuthTokenResponse(
    @SerialName("access_token") val accessToken: String? = null,
    @SerialName("refresh_token") val refreshToken: String? = null,
    val user: AuthUserDto? = null,
    val error: String? = null,
    @SerialName("error_description") val errorDescription: String? = null,
    val msg: String? = null,
)

@Serializable
data class AuthUserDto(
    val id: String = "",
    val email: String? = null,
)

@Serializable
data class HealthProfile(
    val id: String = "",
    @SerialName("user_id") val userId: String = "",
    @SerialName("full_name") val fullName: String? = null,
    @SerialName("blood_group") val bloodGroup: String? = null,
    @SerialName("chronic_conditions") val chronicConditions: List<String> = emptyList(),
    val allergies: List<String> = emptyList(),
    @SerialName("share_mode") val shareMode: String? = "approval_required",
)

@Serializable
data class Medication(
    val id: String = "",
    @SerialName("user_id") val userId: String = "",
    val name: String = "",
    @SerialName("generic_name") val genericName: String? = null,
    val dosage: String? = null,
    val strength: String? = null,
    val frequency: String? = null,
    val route: String? = null,
    val instructions: String? = null,
    @SerialName("prescribing_doctor") val prescribingDoctor: String? = null,
    @SerialName("related_condition") val relatedCondition: String? = null,
    val status: String = "active",
    @SerialName("start_date") val startDate: String? = null,
    @SerialName("end_date") val endDate: String? = null,
)

@Serializable
data class MedicationLog(
    val id: String = "",
    @SerialName("medication_id") val medicationId: String = "",
    @SerialName("user_id") val userId: String = "",
    val status: String = "taken",
    @SerialName("taken_at") val takenAt: String? = null,
)

@Serializable
data class HealthMetric(
    val id: String = "",
    @SerialName("user_id") val userId: String = "",
    @SerialName("metric_type") val metricType: String = "",
    @SerialName("display_name") val displayName: String? = null,
    @SerialName("value_primary") val valuePrimary: Double = 0.0,
    @SerialName("value_secondary") val valueSecondary: Double? = null,
    val unit: String = "",
    @SerialName("recorded_at") val recordedAt: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
)

@Serializable
data class Appointment(
    val id: String = "",
    @SerialName("user_id") val userId: String = "",
    @SerialName("doctor_name") val doctorName: String? = null,
    val specialty: String? = null,
    val hospital: String? = null,
    @SerialName("appointment_date") val appointmentDate: String? = null,
    val status: String = "upcoming",
)

@Serializable
data class MedicalDocument(
    val id: String = "",
    @SerialName("user_id") val userId: String = "",
    val title: String = "",
    @SerialName("document_type") val documentType: String? = null,
    @SerialName("hospital_name") val hospitalName: String? = null,
    @SerialName("document_date") val documentDate: String? = null,
    val status: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
)

@Serializable
data class ClinicalNotification(
    val id: String = "",
    @SerialName("user_id") val userId: String = "",
    val title: String = "",
    val message: String = "",
    val type: String = "reminder",
    @SerialName("is_read") val isRead: Boolean = false,
    @SerialName("created_at") val createdAt: String? = null,
)

data class CopilotChatMessage(
    val id: String,
    val role: String,
    val content: String,
    val isEmergency: Boolean = false,
)

@Serializable
data class CopilotApiResponse(
    val success: Boolean = false,
    val answer: String? = null,
    val reply: String? = null,
    val message: String? = null,
    @SerialName("is_emergency_flag") val isEmergencyFlag: Boolean = false,
)
