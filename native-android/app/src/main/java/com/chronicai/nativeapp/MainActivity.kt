package com.chronicai.nativeapp

import android.Manifest
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.speech.RecognizerIntent
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.chronicai.nativeapp.ui.MainViewModel
import com.chronicai.nativeapp.ui.screens.*
import com.chronicai.nativeapp.ui.theme.ChronicAITheme
import com.chronicai.nativeapp.ui.theme.EmeraldDark
import com.chronicai.nativeapp.ui.theme.EmeraldPrimary
import java.io.File

class MainActivity : ComponentActivity() {
    private val viewModel: MainViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        createNotificationChannel()
        requestRuntimePermissions()

        setContent {
            val state by viewModel.state.collectAsState()
            val darkTheme = state.isDarkTheme ?: isSystemInDarkTheme()

            ChronicAITheme(darkTheme = darkTheme) {
                if (state.session == null) {
                    AuthScreen(
                        state = state,
                        onSignIn = viewModel::signIn,
                        onSignUp = viewModel::signUp,
                    )
                } else {
                    ChronicMainScaffold(
                        viewModel = viewModel,
                        onShowNativeNotification = ::showNativeNotification,
                    )
                }
            }
        }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                "chronicai_alerts",
                "ChronicAI Medication & Vital Alerts",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = "Medication dose reminders and critical vital alerts"
            }
            val mgr = getSystemService(NotificationManager::class.java)
            mgr?.createNotificationChannel(channel)
        }
    }

    private fun showNativeNotification(title: String, body: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED
        ) {
            Toast.makeText(this, "$title: $body", Toast.LENGTH_SHORT).show()
            return
        }
        val notif = NotificationCompat.Builder(this, "chronicai_alerts")
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()
        NotificationManagerCompat.from(this).notify((System.currentTimeMillis() % 100000).toInt(), notif)
    }

    private fun requestRuntimePermissions() {
        val needed = mutableListOf<String>()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            needed += Manifest.permission.CAMERA
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            needed += Manifest.permission.RECORD_AUDIO
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            needed += Manifest.permission.POST_NOTIFICATIONS
        }
        if (needed.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toTypedArray(), 2001)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ChronicMainScaffold(
    viewModel: MainViewModel,
    onShowNativeNotification: (String, String) -> Unit,
) {
    val state by viewModel.state.collectAsState()
    val context = LocalContext.current
    var selectedTab by remember { mutableIntStateOf(0) }
    var showNotificationsSheet by remember { mutableStateOf(false) }
    var pendingCameraUri by remember { mutableStateOf<Uri?>(null) }
    var pendingVoiceCallback by remember { mutableStateOf<((String) -> Unit)?>(null) }

    val snackbarHostState = remember { SnackbarHostState() }
    LaunchedEffect(state.statusMessage) {
        val msg = state.statusMessage ?: return@LaunchedEffect
        snackbarHostState.showSnackbar(msg)
        viewModel.clearStatusMessage()
    }

    val cameraLauncher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { success ->
        val uri = pendingCameraUri
        if (success && uri != null) {
            runCatching {
                context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            }.getOrNull()?.let { bytes ->
                viewModel.uploadAndAnalyzeDocument(bytes, "image/jpeg", "camera_capture.jpg")
            }
        }
    }

    val filePickerLauncher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) {
            runCatching {
                val mime = context.contentResolver.getType(uri) ?: "image/jpeg"
                val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                if (bytes != null) mime to bytes else null
            }.getOrNull()?.let { (mime, bytes) ->
                viewModel.uploadAndAnalyzeDocument(bytes, mime, "uploaded_record")
            }
        }
    }

    val speechLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        if (res.resultCode == Activity.RESULT_OK) {
            val spoken = res.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
            if (!spoken.isNullOrBlank()) {
                pendingVoiceCallback?.invoke(spoken)
            }
        }
        pendingVoiceCallback = null
    }

    val unreadCount = state.bundle.notifications.count { !it.isRead }

    Scaffold(
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            TopAppBar(
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Rounded.Favorite, contentDescription = null, tint = EmeraldPrimary)
                        Text("ChronicAI", fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
                    }
                },
                actions = {
                    IconButton(onClick = { showNotificationsSheet = true }) {
                        BadgedBox(
                            badge = {
                                if (unreadCount > 0) {
                                    Badge { Text("$unreadCount") }
                                }
                            }
                        ) {
                            Icon(Icons.Rounded.Notifications, contentDescription = "Notifications")
                        }
                    }
                },
            )
        },
        bottomBar = {
            NavigationBar {
                val tabs = listOf(
                    Triple("Home", Icons.Rounded.Home, 0),
                    Triple("Meds", Icons.Rounded.Medication, 1),
                    Triple("Vitals", Icons.Rounded.Timeline, 2),
                    Triple("Copilot", Icons.Rounded.MedicalServices, 3),
                    Triple("Vault", Icons.Rounded.Person, 4),
                )
                tabs.forEach { (label, icon, idx) ->
                    NavigationBarItem(
                        selected = selectedTab == idx,
                        onClick = { selectedTab = idx },
                        icon = { Icon(icon, contentDescription = label) },
                        label = { Text(label, fontSize = 11.sp) },
                    )
                }
            }
        },
    ) { padding ->
        Box(modifier = Modifier.fillMaxSize().padding(padding)) {
            when (selectedTab) {
                0 -> DashboardScreen(
                    state = state,
                    onRefresh = viewModel::refreshDashboard,
                    onNavigateTab = { selectedTab = it },
                    onQuickLogVital = { selectedTab = 2 },
                )
                1 -> MedicationsScreen(
                    state = state,
                    onToggleMedication = viewModel::toggleMedication,
                    onScheduleReminder = { med ->
                        onShowNativeNotification(
                            "Medication Reminder: ${med.name}",
                            "Time to take ${med.strength ?: med.dosage ?: "your scheduled dose"} (${med.frequency ?: "Daily"}).",
                        )
                    },
                )
                2 -> VitalsScreen(
                    state = state,
                    onLogVital = viewModel::logVital,
                )
                3 -> CopilotScreen(
                    state = state,
                    onSendMessage = viewModel::sendCopilotMessage,
                    onSetDepth = viewModel::setCopilotDepth,
                    onSetLanguage = viewModel::setCopilotLanguage,
                    onVoiceInput = { callback ->
                        pendingVoiceCallback = callback
                        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                            putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak to ChronicAI Copilot")
                        }
                        runCatching { speechLauncher.launch(intent) }.onFailure {
                            Toast.makeText(context, "Speech recognition unavailable on this device", Toast.LENGTH_SHORT).show()
                        }
                    },
                )
                4 -> VaultProfileScreen(
                    state = state,
                    onCaptureCamera = {
                        val dir = File(context.cacheDir, "captures").apply { mkdirs() }
                        val photoFile = File(dir, "scan_${System.currentTimeMillis()}.jpg")
                        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", photoFile)
                        pendingCameraUri = uri
                        cameraLauncher.launch(uri)
                    },
                    onPickDocument = { filePickerLauncher.launch("*/*") },
                    onToggleTheme = viewModel::toggleTheme,
                    onSignOut = viewModel::signOut,
                )
            }
        }
    }

    if (showNotificationsSheet) {
        ModalBottomSheet(onDismissRequest = { showNotificationsSheet = false }) {
            Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
                Text("Notifications ($unreadCount unread)", fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
                Spacer(Modifier.height(10.dp))
                if (state.bundle.notifications.isEmpty()) {
                    Text(
                        "You're all caught up!",
                        modifier = Modifier.padding(vertical = 24.dp),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    LazyColumn(
                        modifier = Modifier.heightIn(max = 380.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        items(state.bundle.notifications, key = { it.id }) { n ->
                            Card(
                                onClick = { viewModel.markNotificationRead(n.id) },
                                shape = RoundedCornerShape(16.dp),
                                colors = CardDefaults.cardColors(
                                    containerColor = if (n.isRead) MaterialTheme.colorScheme.surface
                                    else EmeraldPrimary.copy(alpha = 0.12f),
                                ),
                            ) {
                                Column(modifier = Modifier.fillMaxWidth().padding(12.dp)) {
                                    Text(n.title, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = if (!n.isRead) EmeraldDark else MaterialTheme.colorScheme.onSurface)
                                    Text(n.message, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }
                Spacer(Modifier.height(18.dp))
            }
        }
    }
}
