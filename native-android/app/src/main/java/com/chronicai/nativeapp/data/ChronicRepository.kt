package com.chronicai.nativeapp.data

import android.util.Base64
import com.chronicai.nativeapp.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.concurrent.TimeUnit

data class DashboardBundle(
    val profile: HealthProfile? = null,
    val medications: List<Medication> = emptyList(),
    val takenMedIdsToday: Set<String> = emptySet(),
    val metrics: List<HealthMetric> = emptyList(),
    val appointments: List<Appointment> = emptyList(),
    val documents: List<MedicalDocument> = emptyList(),
    val notifications: List<ClinicalNotification> = emptyList(),
)

class ChronicRepository {
    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
    }

    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .build()

    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    private val supaUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
    private val anonKey = BuildConfig.SUPABASE_ANON_KEY
    private val apiUrl = BuildConfig.API_BASE_URL.trimEnd('/')

    suspend fun signIn(email: String, password: String): Result<UserSession> = withContext(Dispatchers.IO) {
        runCatching {
            val payload = buildJsonObject {
                put("email", email.trim())
                put("password", password)
            }.toString()

            val req = Request.Builder()
                .url("$supaUrl/auth/v1/token?grant_type=password")
                .addHeader("apikey", anonKey)
                .addHeader("Content-Type", "application/json")
                .post(payload.toRequestBody(jsonMedia))
                .build()

            client.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                val dto = json.decodeFromString<AuthTokenResponse>(raw)
                if (!resp.isSuccessful || dto.accessToken.isNullOrBlank() || dto.user == null) {
                    val err = dto.errorDescription ?: dto.msg ?: dto.error ?: "Invalid email or password"
                    throw IllegalStateException(err)
                }
                UserSession(
                    accessToken = dto.accessToken,
                    refreshToken = dto.refreshToken.orEmpty(),
                    userId = dto.user.id,
                    email = dto.user.email ?: email.trim(),
                )
            }
        }
    }

    suspend fun signUp(email: String, password: String, fullName: String): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val payload = buildJsonObject {
                put("email", email.trim())
                put("password", password)
                put("data", buildJsonObject {
                    put("full_name", fullName.trim())
                    put("role", "patient")
                })
            }.toString()

            val req = Request.Builder()
                .url("$supaUrl/auth/v1/signup")
                .addHeader("apikey", anonKey)
                .addHeader("Content-Type", "application/json")
                .post(payload.toRequestBody(jsonMedia))
                .build()

            client.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    val obj = runCatching { json.parseToJsonElement(raw).jsonObject }.getOrNull()
                    val msg = obj?.get("msg")?.jsonPrimitive?.content
                        ?: obj?.get("error_description")?.jsonPrimitive?.content
                        ?: "Sign up failed"
                    throw IllegalStateException(msg)
                }
                "Account created! Check your email to verify or sign in."
            }
        }
    }

    suspend fun refreshSession(refreshToken: String): Result<UserSession> = withContext(Dispatchers.IO) {
        runCatching {
            val payload = buildJsonObject { put("refresh_token", refreshToken) }.toString()
            val req = Request.Builder()
                .url("$supaUrl/auth/v1/token?grant_type=refresh_token")
                .addHeader("apikey", anonKey)
                .addHeader("Content-Type", "application/json")
                .post(payload.toRequestBody(jsonMedia))
                .build()

            client.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                val dto = json.decodeFromString<AuthTokenResponse>(raw)
                if (!resp.isSuccessful || dto.accessToken.isNullOrBlank() || dto.user == null) {
                    throw IllegalStateException("Session expired")
                }
                UserSession(
                    accessToken = dto.accessToken,
                    refreshToken = dto.refreshToken ?: refreshToken,
                    userId = dto.user.id,
                    email = dto.user.email.orEmpty(),
                )
            }
        }
    }

    private fun getRest(path: String, token: String): String {
        val req = Request.Builder()
            .url("$supaUrl/rest/v1/$path")
            .addHeader("apikey", anonKey)
            .addHeader("Authorization", "Bearer $token")
            .addHeader("Accept", "application/json")
            .get()
            .build()

        client.newCall(req).execute().use { resp ->
            val body = resp.body?.string().orEmpty()
            if (resp.code == 401) throw SecurityException("SESSION_EXPIRED")
            if (!resp.isSuccessful) return "[]"
            return body.ifBlank { "[]" }
        }
    }

    suspend fun fetchDashboardBundle(userId: String, token: String): Result<DashboardBundle> =
        withContext(Dispatchers.IO) {
            runCatching {
                coroutineScope {
                    val todayStart = LocalDate.now(ZoneOffset.UTC).atStartOfDay().toInstant(ZoneOffset.UTC).toString()

                    val profileDef = async {
                        runCatching {
                            val raw = getRest("health_profiles?user_id=eq.$userId&limit=1", token)
                            json.decodeFromString<List<HealthProfile>>(raw).firstOrNull()
                        }.getOrNull()
                    }
                    val medsDef = async {
                        runCatching {
                            val raw = getRest("medications?user_id=eq.$userId&order=created_at.desc", token)
                            json.decodeFromString<List<Medication>>(raw)
                        }.getOrDefault(emptyList())
                    }
                    val logsDef = async {
                        runCatching {
                            val raw = getRest(
                                "medication_logs?user_id=eq.$userId&status=eq.taken&taken_at=gte.$todayStart",
                                token
                            )
                            json.decodeFromString<List<MedicationLog>>(raw)
                                .map { it.medicationId }
                                .toSet()
                        }.getOrDefault(emptySet())
                    }
                    val metricsDef = async {
                        runCatching {
                            val raw = getRest(
                                "health_metrics?user_id=eq.$userId&order=recorded_at.desc&limit=40",
                                token
                            )
                            json.decodeFromString<List<HealthMetric>>(raw)
                        }.getOrDefault(emptyList())
                    }
                    val apptsDef = async {
                        runCatching {
                            val raw = getRest(
                                "appointments?user_id=eq.$userId&order=appointment_date.asc&limit=20",
                                token
                            )
                            json.decodeFromString<List<Appointment>>(raw)
                        }.getOrDefault(emptyList())
                    }
                    val docsDef = async {
                        runCatching {
                            val raw = getRest(
                                "medical_documents?user_id=eq.$userId&order=created_at.desc&limit=30",
                                token
                            )
                            json.decodeFromString<List<MedicalDocument>>(raw)
                        }.getOrDefault(emptyList())
                    }
                    val notifsDef = async {
                        runCatching {
                            val raw = getRest(
                                "clinical_notifications?user_id=eq.$userId&order=created_at.desc&limit=30",
                                token
                            )
                            json.decodeFromString<List<ClinicalNotification>>(raw)
                        }.getOrDefault(emptyList())
                    }

                    DashboardBundle(
                        profile = profileDef.await(),
                        medications = medsDef.await(),
                        takenMedIdsToday = logsDef.await(),
                        metrics = metricsDef.await(),
                        appointments = apptsDef.await(),
                        documents = docsDef.await(),
                        notifications = notifsDef.await(),
                    )
                }
            }
        }

    suspend fun toggleMedicationTaken(
        userId: String,
        token: String,
        medicationId: String,
        markTaken: Boolean,
    ): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            if (markTaken) {
                val payload = buildJsonObject {
                    put("user_id", userId)
                    put("medication_id", medicationId)
                    put("status", "taken")
                    put("taken_at", Instant.now().toString())
                }.toString()
                val req = Request.Builder()
                    .url("$supaUrl/rest/v1/medication_logs")
                    .addHeader("apikey", anonKey)
                    .addHeader("Authorization", "Bearer $token")
                    .addHeader("Content-Type", "application/json")
                    .post(payload.toRequestBody(jsonMedia))
                    .build()
                client.newCall(req).execute().use { if (!it.isSuccessful) throw IllegalStateException("Failed to log dose") }
            } else {
                val todayStart = LocalDate.now(ZoneOffset.UTC).atStartOfDay().toInstant(ZoneOffset.UTC).toString()
                val req = Request.Builder()
                    .url("$supaUrl/rest/v1/medication_logs?user_id=eq.$userId&medication_id=eq.$medicationId&taken_at=gte.$todayStart")
                    .addHeader("apikey", anonKey)
                    .addHeader("Authorization", "Bearer $token")
                    .delete()
                    .build()
                client.newCall(req).execute().use { if (!it.isSuccessful) throw IllegalStateException("Failed to undo dose") }
            }
        }
    }

    suspend fun logVital(
        userId: String,
        token: String,
        metricType: String,
        displayName: String,
        valuePrimary: Double,
        valueSecondary: Double?,
        unit: String,
    ): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val payload = buildJsonObject {
                put("user_id", userId)
                put("metric_type", metricType)
                put("display_name", displayName)
                put("value_primary", valuePrimary)
                if (valueSecondary != null) put("value_secondary", valueSecondary)
                put("unit", unit)
                put("recorded_at", Instant.now().toString())
            }.toString()

            val req = Request.Builder()
                .url("$supaUrl/rest/v1/health_metrics")
                .addHeader("apikey", anonKey)
                .addHeader("Authorization", "Bearer $token")
                .addHeader("Content-Type", "application/json")
                .post(payload.toRequestBody(jsonMedia))
                .build()

            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) throw IllegalStateException("Failed to save vital (${resp.code})")
            }
        }
    }

    suspend fun markNotificationRead(token: String, notificationId: String): Result<Unit> =
        withContext(Dispatchers.IO) {
            runCatching {
                val payload = buildJsonObject { put("is_read", true) }.toString()
                val req = Request.Builder()
                    .url("$supaUrl/rest/v1/clinical_notifications?id=eq.$notificationId")
                    .addHeader("apikey", anonKey)
                    .addHeader("Authorization", "Bearer $token")
                    .addHeader("Content-Type", "application/json")
                    .patch(payload.toRequestBody(jsonMedia))
                    .build()
                client.newCall(req).execute().close()
            }
        }

    suspend fun askCopilot(
        userId: String,
        query: String,
        history: List<CopilotChatMessage>,
        depth: String = "plain",
        language: String = "en",
    ): Result<Pair<String, Boolean>> = withContext(Dispatchers.IO) {
        runCatching {
            val msgsArray: JsonArray = buildJsonArray {
                history.takeLast(8).forEach { msg ->
                    add(buildJsonObject {
                        put("role", msg.role)
                        put("content", msg.content)
                    })
                }
            }
            val payload = buildJsonObject {
                put("userId", userId)
                put("query", query)
                put("messages", msgsArray)
                put("explanationDepth", depth)
                put("userLanguage", language)
            }.toString()

            val req = Request.Builder()
                .url("$apiUrl/api/assistant/chat")
                .addHeader("Content-Type", "application/json")
                .post(payload.toRequestBody(jsonMedia))
                .build()

            client.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                val parsed = json.decodeFromString<CopilotApiResponse>(raw)
                val text = parsed.answer ?: parsed.reply ?: parsed.message
                if (!resp.isSuccessful || text.isNullOrBlank()) {
                    throw IllegalStateException(parsed.message ?: "Copilot request failed (${resp.code})")
                }
                text to parsed.isEmergencyFlag
            }
        }
    }

    suspend fun analyzeDocumentBase64(
        userId: String,
        token: String,
        fileBytes: ByteArray,
        mimeType: String,
        fileName: String,
    ): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val b64 = Base64.encodeToString(fileBytes, Base64.NO_WRAP)
            val payload = buildJsonObject {
                put("userId", userId)
                put("fileName", fileName)
                put("mimeType", mimeType)
                put("base64Data", b64)
            }.toString()

            val req = Request.Builder()
                .url("$apiUrl/api/records/analyze")
                .addHeader("Content-Type", "application/json")
                .addHeader("Authorization", "Bearer $token")
                .post(payload.toRequestBody(jsonMedia))
                .build()

            client.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    throw IllegalStateException("OCR analysis returned ${resp.code}")
                }
                val obj = runCatching { json.parseToJsonElement(raw).jsonObject }.getOrNull()
                val summary = (obj?.get("data") as? JsonObject)?.get("summary")?.jsonPrimitive?.content
                    ?: obj?.get("summary")?.jsonPrimitive?.content
                    ?: "Document analyzed successfully!"
                summary
            }
        }
    }
}
