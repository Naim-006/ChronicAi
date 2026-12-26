package com.chronicai.nativeapp.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chronicai.nativeapp.ui.MainUiState
import com.chronicai.nativeapp.ui.theme.EmeraldDark
import com.chronicai.nativeapp.ui.theme.EmeraldPrimary

private data class VitalPreset(
    val type: String,
    val label: String,
    val unit: String,
    val hasSecondary: Boolean = false,
)

private val PRESETS = listOf(
    VitalPreset("glucose", "Fasting Glucose", "mg/dL"),
    VitalPreset("blood_pressure", "Blood Pressure", "mmHg", hasSecondary = true),
    VitalPreset("heart_rate", "Heart Rate", "bpm"),
    VitalPreset("hba1c", "HbA1c", "%"),
    VitalPreset("weight", "Weight", "kg"),
)

@Composable
fun VitalsScreen(
    state: MainUiState,
    onLogVital: (String, String, Double, Double?, String) -> Unit,
) {
    var selectedPreset by remember { mutableStateOf(PRESETS.first()) }
    var primaryInput by remember { mutableStateOf("") }
    var secondaryInput by remember { mutableStateOf("") }

    val filteredMetrics = remember(state.bundle.metrics, selectedPreset) {
        state.bundle.metrics.filter { it.metricType == selectedPreset.type }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Text("BIOMETRICS & TRENDS", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = EmeraldDark)
            Text("Vitals & Lab Log", fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
        }

        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                PRESETS.take(3).forEach { preset ->
                    FilterChip(
                        selected = selectedPreset.type == preset.type,
                        onClick = { selectedPreset = preset },
                        label = { Text(preset.label.split(" ").last(), fontSize = 11.sp) },
                    )
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                PRESETS.drop(3).forEach { preset ->
                    FilterChip(
                        selected = selectedPreset.type == preset.type,
                        onClick = { selectedPreset = preset },
                        label = { Text(preset.label, fontSize = 11.sp) },
                    )
                }
            }
        }

        // Quick Log Card
        item {
            Card(
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Log ${selectedPreset.label}", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = primaryInput,
                            onValueChange = { primaryInput = it },
                            label = {
                                Text(if (selectedPreset.hasSecondary) "Systolic (${selectedPreset.unit})" else "Value (${selectedPreset.unit})")
                            },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(14.dp),
                        )
                        if (selectedPreset.hasSecondary) {
                            OutlinedTextField(
                                value = secondaryInput,
                                onValueChange = { secondaryInput = it },
                                label = { Text("Diastolic") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(14.dp),
                            )
                        }
                    }
                    Button(
                        onClick = {
                            val p = primaryInput.toDoubleOrNull() ?: return@Button
                            val s = if (selectedPreset.hasSecondary) secondaryInput.toDoubleOrNull() else null
                            onLogVital(selectedPreset.type, selectedPreset.label, p, s, selectedPreset.unit)
                            primaryInput = ""
                            secondaryInput = ""
                        },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = EmeraldPrimary),
                    ) {
                        Text("Save Reading", fontWeight = FontWeight.Bold, color = Color(0xFF031A13))
                    }
                }
            }
        }

        // Trend Chart Canvas
        if (filteredMetrics.size >= 2) {
            item {
                val vals = remember(filteredMetrics) {
                    filteredMetrics.take(12).reversed().map { it.valuePrimary.toFloat() }
                }
                Card(
                    shape = RoundedCornerShape(22.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Text("${selectedPreset.label} Trend", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                        Spacer(Modifier.height(10.dp))
                        Canvas(modifier = Modifier.fillMaxWidth().height(90.dp)) {
                            val minV = vals.min()
                            val maxV = vals.max()
                            val span = (maxV - minV).takeIf { it > 0.01f } ?: 1f
                            val pts = vals.mapIndexed { i, v ->
                                val x = 14f + (i.toFloat() / (vals.size - 1)) * (size.width - 28f)
                                val y = size.height - 14f - ((v - minV) / span) * (size.height - 28f)
                                Offset(x, y)
                            }
                            val path = Path().apply {
                                moveTo(pts.first().x, pts.first().y)
                                for (i in 1 until pts.size) {
                                    val prev = pts[i - 1]
                                    val cur = pts[i]
                                    val midX = (prev.x + cur.x) / 2f
                                    cubicTo(midX, prev.y, midX, cur.y, cur.x, cur.y)
                                }
                            }
                            drawPath(path, color = EmeraldPrimary, style = Stroke(width = 3.dp.toPx(), cap = StrokeCap.Round))
                            pts.forEach { p -> drawCircle(color = EmeraldPrimary, radius = 4.dp.toPx(), center = p) }
                        }
                    }
                }
            }
        }

        items(filteredMetrics, key = { it.id.ifBlank { "${it.metricType}_${it.recordedAt}" } }) { m ->
            Card(
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(14.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column {
                        Text(m.displayName ?: m.metricType, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text(
                            (m.recordedAt ?: m.createdAt ?: "").take(10),
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    val formatted = if (m.valueSecondary != null) {
                        "${m.valuePrimary.toInt()}/${m.valueSecondary.toInt()} ${m.unit}"
                    } else {
                        "${m.valuePrimary} ${m.unit}"
                    }
                    Text(formatted, fontWeight = FontWeight.Black, fontSize = 15.sp, color = EmeraldDark)
                }
            }
        }
    }
}
