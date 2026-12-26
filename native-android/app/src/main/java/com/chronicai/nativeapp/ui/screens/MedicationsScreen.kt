package com.chronicai.nativeapp.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.Medication
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chronicai.nativeapp.data.Medication
import com.chronicai.nativeapp.ui.MainUiState
import com.chronicai.nativeapp.ui.theme.EmeraldDark
import com.chronicai.nativeapp.ui.theme.EmeraldPrimary

@Composable
fun MedicationsScreen(
    state: MainUiState,
    onToggleMedication: (String) -> Unit,
    onScheduleReminder: (Medication) -> Unit,
) {
    val activeMeds = remember(state.bundle.medications) {
        state.bundle.medications.filter { it.status.equals("active", ignoreCase = true) }
    }
    val inactiveMeds = remember(state.bundle.medications) {
        state.bundle.medications.filter { !it.status.equals("active", ignoreCase = true) }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column {
                    Text("DAILY PROTOCOL", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = EmeraldDark)
                    Text("Medications (${state.bundle.medications.size})", fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
                }
                Text(
                    text = "${state.bundle.takenMedIdsToday.size}/${activeMeds.size} Taken",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = EmeraldDark,
                )
            }
        }

        if (state.bundle.medications.isEmpty()) {
            item {
                Card(shape = RoundedCornerShape(20.dp)) {
                    Box(modifier = Modifier.fillMaxWidth().padding(28.dp), contentAlignment = Alignment.Center) {
                        Text("No medications recorded yet.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        } else {
            items(activeMeds, key = { it.id }) { med ->
                MedicationCard(
                    med = med,
                    isTaken = state.bundle.takenMedIdsToday.contains(med.id),
                    isInactive = false,
                    onToggle = { onToggleMedication(med.id) },
                    onReminder = { onScheduleReminder(med) },
                )
            }

            if (activeMeds.isNotEmpty() && inactiveMeds.isNotEmpty()) {
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        HorizontalDivider(modifier = Modifier.weight(1f))
                        Text(
                            text = "INACTIVE & COMPLETED (${inactiveMeds.size})",
                            fontSize = 10.sp,
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = 1.2.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        HorizontalDivider(modifier = Modifier.weight(1f))
                    }
                }
            }

            items(inactiveMeds, key = { it.id }) { med ->
                MedicationCard(
                    med = med,
                    isTaken = state.bundle.takenMedIdsToday.contains(med.id),
                    isInactive = true,
                    onToggle = { onToggleMedication(med.id) },
                    onReminder = { onScheduleReminder(med) },
                )
            }
        }
    }
}

@Composable
private fun MedicationCard(
    med: Medication,
    isTaken: Boolean,
    isInactive: Boolean,
    onToggle: () -> Unit,
    onReminder: () -> Unit,
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .alpha(if (isInactive) 0.72f else 1f),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
    ) {
        Row(
            modifier = Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = EmeraldPrimary.copy(alpha = 0.14f),
                modifier = Modifier.size(40.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(Icons.Rounded.Medication, contentDescription = null, tint = EmeraldDark)
                }
            }

            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(med.name, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
                Text(
                    listOfNotNull(med.strength ?: med.dosage, med.frequency)
                        .joinToString(" · ")
                        .ifBlank { "Scheduled dose" },
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                med.instructions?.takeIf { it.isNotBlank() }?.let { inst ->
                    Text(inst, fontSize = 11.sp, color = EmeraldDark)
                }
            }

            if (!isInactive) {
                IconButton(onClick = onReminder) {
                    Icon(
                        Icons.Rounded.NotificationsActive,
                        contentDescription = "Set Reminder",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            Button(
                onClick = onToggle,
                shape = RoundedCornerShape(14.dp),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (isTaken) EmeraldPrimary else MaterialTheme.colorScheme.surfaceVariant,
                    contentColor = if (isTaken) Color(0xFF031A13) else MaterialTheme.colorScheme.onSurface,
                ),
            ) {
                Icon(Icons.Rounded.Check, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(4.dp))
                Text(if (isTaken) "Taken" else "Log", fontWeight = FontWeight.Bold, fontSize = 12.sp)
            }
        }
    }
}
