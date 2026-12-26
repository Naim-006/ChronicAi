package com.chronicai.nativeapp.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chronicai.nativeapp.ui.MainUiState
import com.chronicai.nativeapp.ui.theme.EmeraldDark
import com.chronicai.nativeapp.ui.theme.EmeraldPrimary

@Composable
fun CopilotScreen(
    state: MainUiState,
    onSendMessage: (String) -> Unit,
    onSetDepth: (String) -> Unit,
    onSetLanguage: (String) -> Unit,
    onVoiceInput: ((String) -> Unit) -> Unit,
) {
    var input by remember { mutableStateOf("") }
    val listState = rememberLazyListState()

    LaunchedEffect(state.chatMessages.size) {
        if (state.chatMessages.isNotEmpty()) {
            listState.animateScrollToItem(state.chatMessages.lastIndex)
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        // Header + Mode Chips
        Surface(tonalElevation = 2.dp) {
            Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp)) {
                Text("CLINICAL COPILOT", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = EmeraldDark)
                Text("Grounded AI Assistant", fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
                Spacer(Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("plain" to "Plain", "clinical" to "Clinical").forEach { (key, label) ->
                        FilterChip(
                            selected = state.copilotDepth == key,
                            onClick = { onSetDepth(key) },
                            label = { Text(label, fontSize = 11.sp) },
                        )
                    }
                    Spacer(Modifier.width(6.dp))
                    listOf("en" to "EN", "bn" to "BN", "es" to "ES").forEach { (code, label) ->
                        FilterChip(
                            selected = state.copilotLanguage == code,
                            onClick = { onSetLanguage(code) },
                            label = { Text(label, fontSize = 11.sp) },
                        )
                    }
                }
            }
        }

        // Chat Messages
        LazyColumn(
            state = listState,
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            items(state.chatMessages, key = { it.id }) { msg ->
                val isUser = msg.role == "user"
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start,
                ) {
                    Surface(
                        shape = RoundedCornerShape(
                            topStart = 18.dp,
                            topEnd = 18.dp,
                            bottomStart = if (isUser) 18.dp else 4.dp,
                            bottomEnd = if (isUser) 4.dp else 18.dp,
                        ),
                        color = when {
                            msg.isEmergency -> MaterialTheme.colorScheme.errorContainer
                            isUser -> EmeraldPrimary
                            else -> MaterialTheme.colorScheme.surface
                        },
                        tonalElevation = if (isUser) 0.dp else 2.dp,
                        modifier = Modifier.widthIn(max = 310.dp),
                    ) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            if (msg.isEmergency) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Icon(Icons.Rounded.Warning, contentDescription = null, tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(16.dp))
                                    Text("Emergency Triage Alert", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = MaterialTheme.colorScheme.error)
                                }
                            }
                            Text(
                                text = msg.content,
                                fontSize = 13.5.sp,
                                color = if (isUser) Color(0xFF031A13) else MaterialTheme.colorScheme.onSurface,
                            )
                        }
                    }
                }
            }

            if (state.isCopilotTyping) {
                item {
                    Text(
                        text = "Copilot is analyzing your records...",
                        fontSize = 12.sp,
                        color = EmeraldDark,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }
        }

        // Input Bar
        Surface(tonalElevation = 4.dp) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                IconButton(
                    onClick = { onVoiceInput { spoken -> input = spoken } },
                ) {
                    Icon(Icons.Rounded.Mic, contentDescription = "Voice Input", tint = EmeraldDark)
                }

                OutlinedTextField(
                    value = input,
                    onValueChange = { input = it },
                    placeholder = { Text("Ask about labs, meds, or log vitals...", fontSize = 13.sp) },
                    modifier = Modifier.weight(1f),
                    maxLines = 3,
                    shape = RoundedCornerShape(22.dp),
                )

                FilledIconButton(
                    onClick = {
                        val q = input.trim()
                        if (q.isNotEmpty()) {
                            input = ""
                            onSendMessage(q)
                        }
                    },
                    enabled = input.isNotBlank() && !state.isCopilotTyping,
                    colors = IconButtonDefaults.filledIconButtonColors(containerColor = EmeraldPrimary),
                ) {
                    Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Send", tint = Color(0xFF031A13))
                }
            }
        }
    }
}
