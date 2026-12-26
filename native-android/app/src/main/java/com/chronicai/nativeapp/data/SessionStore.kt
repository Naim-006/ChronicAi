package com.chronicai.nativeapp.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

class SessionStore(context: Context) {
    private val prefs: SharedPreferences = run {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context,
            "chronicai_secure_session",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }

    fun saveSession(session: UserSession) {
        prefs.edit()
            .putString("access_token", session.accessToken)
            .putString("refresh_token", session.refreshToken)
            .putString("user_id", session.userId)
            .putString("email", session.email)
            .apply()
    }

    fun getSession(): UserSession? {
        val token = prefs.getString("access_token", null) ?: return null
        val refresh = prefs.getString("refresh_token", "") ?: ""
        val userId = prefs.getString("user_id", null) ?: return null
        val email = prefs.getString("email", "") ?: ""
        return UserSession(token, refresh, userId, email)
    }

    fun clear() {
        prefs.edit().clear().apply()
    }
}
