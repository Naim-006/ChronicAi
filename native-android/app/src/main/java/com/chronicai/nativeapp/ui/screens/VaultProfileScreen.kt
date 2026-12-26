package com.chronicai.nativeapp.ui.screens

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.UploadFile
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chronicai.nativeapp.ui.MainUiState
import com.chronicai.nativeapp.ui.theme.EmeraldDark
import com.chronicai.nativeapp.ui.theme.EmeraldPrimary
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter

@Composable
fun VaultProfileScreen(
    state: MainUiState,
    onCaptureCamera: () -> Unit,
    onPickDocument: () -> Unit,
    onToggleTheme: () -> Unit,
    onSignOut: () -> Unit,
) {
    val userId = state.session?.userId.orEmpty()
    val qrBitmap = remember(userId) {
        if (userId.isBlank()) null else generateQrBitmap("chronicai:patient:$userId", 420)
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            Text("VAULT & HEALTH PASSPORT", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = EmeraldDark)
            Text(state.bundle.profile?.fullName ?: state.session?.email ?: "Health Profile", fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
        }

        // Camera & Document OCR Intake
        item {
            Card(
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Scan Prescription or Lab Report", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Text(
                        "Capture directly with Camera or choose an image/PDF for Gemini Vision OCR extraction.",
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Button(
                            onClick = onCaptureCamera,
                            enabled = !state.isUploadingOcr,
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = EmeraldPrimary),
                        ) {
                            Icon(Icons.Rounded.CameraAlt, contentDescription = null, tint = Color(0xFF031A13), modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Camera", fontWeight = FontWeight.Bold, color = Color(0xFF031A13))
                        }
                        OutlinedButton(
                            onClick = onPickDocument,
                            enabled = !state.isUploadingOcr,
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(14.dp),
                        ) {
                            Icon(Icons.Rounded.UploadFile, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Upload File", fontWeight = FontWeight.Bold)
                        }
                    }

                    if (state.isUploadingOcr) {
                        LinearProgressIndicator(modifier = Modifier.fillMaxWidth(), color = EmeraldPrimary)
                    }
                    state.ocrResultMessage?.let { msg ->
                        Text(msg, fontSize = 12.sp, color = EmeraldDark, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }

        // Native QR Code Share Card
        if (qrBitmap != null) {
            item {
                Card(
                    shape = RoundedCornerShape(22.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text("Doctor QR Access ID", fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
                        Box(
                            modifier = Modifier
                                .background(Color.White, RoundedCornerShape(16.dp))
                                .padding(10.dp),
                        ) {
                            Image(
                                bitmap = qrBitmap.asImageBitmap(),
                                contentDescription = "Patient QR Code",
                                modifier = Modifier.size(170.dp),
                            )
                        }
                        Text(
                            "Share mode: ${state.bundle.profile?.shareMode ?: "approval_required"}",
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }

        // Recent Documents
        item {
            Text("MEDICAL VAULT (${state.bundle.documents.size})", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        items(state.bundle.documents.take(8), key = { it.id }) { doc ->
            Card(
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(Icons.Rounded.Description, contentDescription = null, tint = EmeraldDark)
                    Column(modifier = Modifier.weight(1f)) {
                        Text(doc.title.ifBlank { doc.documentType ?: "Medical Record" }, fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
                        Text(
                            listOfNotNull(doc.documentType, doc.hospitalName, doc.documentDate?.take(10)).joinToString(" · "),
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }

        // Controls
        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(
                    onClick = onToggleTheme,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(14.dp),
                ) {
                    Icon(Icons.Rounded.DarkMode, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Theme")
                }
                Button(
                    onClick = onSignOut,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                ) {
                    Icon(Icons.AutoMirrored.Rounded.Logout, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Sign Out")
                }
            }
        }
    }
}

private fun generateQrBitmap(content: String, sizePx: Int): Bitmap? {
    return runCatching {
        val matrix = QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, sizePx, sizePx)
        Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.RGB_565).apply {
            for (x in 0 until sizePx) {
                for (y in 0 until sizePx) {
                    setPixel(x, y, if (matrix[x, y]) android.graphics.Color.BLACK else android.graphics.Color.WHITE)
                }
            }
        }
    }.getOrNull()
}
