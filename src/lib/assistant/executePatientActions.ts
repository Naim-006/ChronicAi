import type { SupabaseClient } from "@supabase/supabase-js";

export interface CopilotActionInput {
  type: string;
  payload?: Record<string, any>;
}

export interface ExecutedCopilotAction {
  type: string;
  label: string;
  status: "done" | "skipped";
}

export async function executePatientActions(
  supabase: SupabaseClient,
  userId: string,
  actions: CopilotActionInput[]
): Promise<ExecutedCopilotAction[]> {
  if (!Array.isArray(actions) || actions.length === 0 || !userId) {
    return [];
  }

  const results: ExecutedCopilotAction[] = [];

  for (const action of actions.slice(0, 6)) {
    const p = action?.payload || {};
    try {
      switch (action.type) {
        case "add_medication": {
          const name = String(p.name || "").trim();
          if (!name) break;
          const { error } = await supabase.from("medications").insert({
            user_id: userId,
            name,
            dosage: p.dosage ? String(p.dosage) : "As prescribed",
            frequency: p.frequency ? String(p.frequency) : "Once daily",
            schedule_times: Array.isArray(p.schedule_times) ? p.schedule_times : ["08:00"],
            instructions: p.instructions ? String(p.instructions) : null,
            status: "active",
            start_date: new Date().toISOString().split("T")[0],
          });
          results.push({
            type: action.type,
            label: error ? `Could not add ${name}` : `Added medication: ${name}${p.dosage ? ` (${p.dosage})` : ""}`,
            status: error ? "skipped" : "done",
          });
          break;
        }

        case "update_medication": {
          const targetId = p.id ? String(p.id) : null;
          const targetName = p.name ? String(p.name).trim() : "";
          let medId = targetId;
          if (!medId && targetName) {
            const { data: found } = await supabase
              .from("medications")
              .select("id, name")
              .eq("user_id", userId)
              .ilike("name", `%${targetName}%`)
              .limit(1)
              .maybeSingle();
            medId = found?.id || null;
          }
          if (!medId) {
            results.push({ type: action.type, label: `Medication "${targetName}" not found`, status: "skipped" });
            break;
          }
          const updates: Record<string, any> = {};
          if (p.dosage !== undefined) updates.dosage = String(p.dosage);
          if (p.frequency !== undefined) updates.frequency = String(p.frequency);
          if (p.instructions !== undefined) updates.instructions = String(p.instructions);
          if (p.status !== undefined) updates.status = String(p.status);
          if (Object.keys(updates).length === 0) break;

          const { error } = await supabase
            .from("medications")
            .update(updates)
            .eq("id", medId)
            .eq("user_id", userId);
          results.push({
            type: action.type,
            label: error ? `Failed updating ${targetName || "medication"}` : `Updated medication: ${targetName || medId}`,
            status: error ? "skipped" : "done",
          });
          break;
        }

        case "delete_medication": {
          const targetId = p.id ? String(p.id) : null;
          const targetName = p.name ? String(p.name).trim() : "";
          let medId = targetId;
          let labelName = targetName;
          if (!medId && targetName) {
            const { data: found } = await supabase
              .from("medications")
              .select("id, name")
              .eq("user_id", userId)
              .ilike("name", `%${targetName}%`)
              .limit(1)
              .maybeSingle();
            medId = found?.id || null;
            labelName = found?.name || targetName;
          }
          if (!medId) {
            results.push({ type: action.type, label: `Medication "${targetName}" not found`, status: "skipped" });
            break;
          }
          const { error } = await supabase
            .from("medications")
            .delete()
            .eq("id", medId)
            .eq("user_id", userId);
          results.push({
            type: action.type,
            label: error ? `Could not delete ${labelName}` : `Removed medication: ${labelName}`,
            status: error ? "skipped" : "done",
          });
          break;
        }

        case "log_metric": {
          const metricType = String(p.metric_type || "").trim();
          const val1 = Number(p.value_primary);
          if (!metricType || Number.isNaN(val1)) break;
          const val2 = p.value_secondary !== undefined && p.value_secondary !== null ? Number(p.value_secondary) : null;
          const unit = p.unit ? String(p.unit) : metricType === "blood_pressure" ? "mmHg" : metricType === "glucose" ? "mg/dL" : metricType === "heart_rate" ? "bpm" : "";
          const { error } = await supabase.from("health_metrics").insert({
            user_id: userId,
            metric_type: metricType,
            value_primary: val1,
            value_secondary: val2,
            unit,
            context: p.context ? String(p.context) : null,
            notes: p.notes ? String(p.notes) : "Logged via Clinical Copilot",
            recorded_at: new Date().toISOString(),
          });
          const displayVal = val2 !== null && !Number.isNaN(val2) ? `${val1}/${val2} ${unit}` : `${val1} ${unit}`;
          results.push({
            type: action.type,
            label: error ? `Failed logging ${metricType}` : `Logged ${metricType.replace("_", " ")}: ${displayVal.trim()}`,
            status: error ? "skipped" : "done",
          });
          break;
        }

        case "delete_metric": {
          let metricId = p.id ? String(p.id) : null;
          const metricType = p.metric_type ? String(p.metric_type) : "";
          if (!metricId && metricType) {
            const { data: latest } = await supabase
              .from("health_metrics")
              .select("id")
              .eq("user_id", userId)
              .eq("metric_type", metricType)
              .order("recorded_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            metricId = latest?.id || null;
          }
          if (!metricId) break;
          const { error } = await supabase
            .from("health_metrics")
            .delete()
            .eq("id", metricId)
            .eq("user_id", userId);
          results.push({
            type: action.type,
            label: error ? "Could not delete reading" : `Deleted latest ${metricType || "vital"} reading`,
            status: error ? "skipped" : "done",
          });
          break;
        }

        case "add_appointment": {
          const doctorName = String(p.doctor_name || "").trim();
          const date = String(p.appointment_date || "").trim();
          if (!doctorName || !date) break;
          const { error } = await supabase.from("appointments").insert({
            user_id: userId,
            doctor_name: doctorName,
            specialty: p.specialty ? String(p.specialty) : "General Consultation",
            clinic_or_hospital: p.clinic_or_hospital ? String(p.clinic_or_hospital) : "Clinic",
            appointment_date: date,
            appointment_time: p.appointment_time ? String(p.appointment_time) : "10:00 AM",
            reason: p.reason ? String(p.reason) : "Follow-up consultation",
            status: "upcoming",
          });
          results.push({
            type: action.type,
            label: error ? `Failed scheduling ${doctorName}` : `Scheduled visit: ${doctorName} (${date})`,
            status: error ? "skipped" : "done",
          });
          break;
        }

        case "update_appointment": {
          let aptId = p.id ? String(p.id) : null;
          const docQuery = p.doctor_name ? String(p.doctor_name).trim() : "";
          if (!aptId && docQuery) {
            const { data: found } = await supabase
              .from("appointments")
              .select("id")
              .eq("user_id", userId)
              .ilike("doctor_name", `%${docQuery}%`)
              .order("appointment_date", { ascending: true })
              .limit(1)
              .maybeSingle();
            aptId = found?.id || null;
          }
          if (!aptId) break;
          const updates: Record<string, any> = {};
          if (p.appointment_date) updates.appointment_date = String(p.appointment_date);
          if (p.appointment_time) updates.appointment_time = String(p.appointment_time);
          if (p.status) updates.status = String(p.status);
          if (p.reason) updates.reason = String(p.reason);
          if (Object.keys(updates).length === 0) break;

          const { error } = await supabase
            .from("appointments")
            .update(updates)
            .eq("id", aptId)
            .eq("user_id", userId);
          results.push({
            type: action.type,
            label: error ? "Could not update appointment" : `Updated appointment${docQuery ? `: ${docQuery}` : ""}`,
            status: error ? "skipped" : "done",
          });
          break;
        }

        case "delete_appointment": {
          let aptId = p.id ? String(p.id) : null;
          const docQuery = p.doctor_name ? String(p.doctor_name).trim() : "";
          if (!aptId && docQuery) {
            const { data: found } = await supabase
              .from("appointments")
              .select("id")
              .eq("user_id", userId)
              .ilike("doctor_name", `%${docQuery}%`)
              .limit(1)
              .maybeSingle();
            aptId = found?.id || null;
          }
          if (!aptId) break;
          const { error } = await supabase
            .from("appointments")
            .delete()
            .eq("id", aptId)
            .eq("user_id", userId);
          results.push({
            type: action.type,
            label: error ? "Could not cancel appointment" : `Cancelled appointment${docQuery ? `: ${docQuery}` : ""}`,
            status: error ? "skipped" : "done",
          });
          break;
        }

        case "add_condition":
        case "update_condition":
        case "delete_condition": {
          const { data: prof } = await supabase
            .from("health_profiles")
            .select("chronic_conditions")
            .eq("user_id", userId)
            .maybeSingle();
          const current: any[] = Array.isArray(prof?.chronic_conditions) ? prof.chronic_conditions : [];
          const condName = String(p.name || "").trim();
          if (!condName) break;

          let next = current;
          let label = "";
          if (action.type === "add_condition") {
            next = [
              {
                id: `cond-${Date.now()}`,
                name: condName,
                status: p.status || "active",
                diagnosed_date: p.diagnosed_date || new Date().toISOString().split("T")[0],
                notes: p.notes || "Added via Clinical Copilot",
              },
              ...current,
            ];
            label = `Added condition: ${condName}`;
          } else if (action.type === "update_condition") {
            next = current.map((c) =>
              String(c?.name || "").toLowerCase().includes(condName.toLowerCase())
                ? { ...c, ...(p.status ? { status: p.status } : {}), ...(p.notes ? { notes: p.notes } : {}) }
                : c
            );
            label = `Updated condition: ${condName}`;
          } else {
            next = current.filter(
              (c) => !String(c?.name || "").toLowerCase().includes(condName.toLowerCase())
            );
            label = `Removed condition: ${condName}`;
          }

          const { error } = await supabase
            .from("health_profiles")
            .update({ chronic_conditions: next })
            .eq("user_id", userId);
          results.push({
            type: action.type,
            label: error ? `Failed updating ${condName}` : label,
            status: error ? "skipped" : "done",
          });
          break;
        }

        case "update_profile": {
          const allowed: Record<string, any> = {};
          for (const key of [
            "full_name",
            "blood_group",
            "height_cm",
            "weight_kg",
            "allergies",
            "emergency_contact_name",
            "emergency_contact_phone",
          ]) {
            if (p[key] !== undefined) allowed[key] = p[key];
          }
          if (Object.keys(allowed).length === 0) break;
          const { error } = await supabase
            .from("health_profiles")
            .update(allowed)
            .eq("user_id", userId);
          results.push({
            type: action.type,
            label: error ? "Could not update health profile" : "Updated health profile",
            status: error ? "skipped" : "done",
          });
          break;
        }

        default:
          break;
      }
    } catch {
      results.push({ type: action.type, label: `Failed ${action.type}`, status: "skipped" });
    }
  }

  return results;
}
