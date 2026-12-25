package dev.gianluca.horamarcada.hora.alarm

import android.content.Context
import android.content.SharedPreferences
import dev.gianluca.horamarcada.hora.core.Recurrence
import dev.gianluca.horamarcada.hora.core.RingTime
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

/** Um toque do despertador, como o JS o descreveu. */
data class RingSpec(val hour: Int, val minute: Int, val dayOffset: Int, val role: String) {
    val time: RingTime get() = RingTime(hour, minute, dayOffset)
}

/**
 * Um despertador, do jeito que o motor precisa dele para tocar sem o JS de pé.
 *
 * É uma cópia, e não uma leitura do banco do app, de propósito: o expo-sqlite traz o
 * próprio SQLite compilado, e abrir o mesmo arquivo por outra biblioteca no mesmo
 * processo é uma das receitas conhecidas de corromper o banco. O JS empurra este
 * retrato a cada escrita (`syncAlarms`), e o que o nativo muda sozinho volta pela
 * fila de [AlarmStore.pendingChanges].
 */
data class AlarmSpec(
    val id: Long,
    /** O que a tela do alarme mostra: o nome, ou o título do evento. */
    val title: String,
    val enabled: Boolean,
    val recurrence: Recurrence,
    val rings: List<RingSpec>,
    val skipNextFireAt: Long?,
    val soundUri: String?,
    val soundLabel: String?,
    val volumePercent: Int,
    val escalateVolume: Boolean,
    val vibrate: Boolean,
    val snoozeMinutes: Int,
    val maxSnoozes: Int,
    val eventId: Long?,
) {
    val ringTimes: List<RingTime> get() = rings.map { it.time }

    fun toJson(): JSONObject = JSONObject().apply {
        put("id", id)
        put("title", title)
        put("enabled", enabled)
        put("repeatKind", recurrence.kind.name)
        put("daysMask", recurrence.daysMask)
        put("intervalWeeks", recurrence.intervalWeeks)
        put("anchorDate", recurrence.anchorDate?.toString() ?: JSONObject.NULL)
        put("ordinalMask", recurrence.ordinalMask)
        put("monthDaysMask", recurrence.monthDaysMask)
        put("rings", JSONArray().apply {
            rings.forEach {
                put(JSONObject().apply {
                    put("hour", it.hour)
                    put("minute", it.minute)
                    put("dayOffset", it.dayOffset)
                    put("role", it.role)
                })
            }
        })
        put("skipNextFireAt", skipNextFireAt ?: JSONObject.NULL)
        put("soundUri", soundUri ?: JSONObject.NULL)
        put("soundLabel", soundLabel ?: JSONObject.NULL)
        put("volumePercent", volumePercent)
        put("escalateVolume", escalateVolume)
        put("vibrate", vibrate)
        put("snoozeMinutes", snoozeMinutes)
        put("maxSnoozes", maxSnoozes)
        put("eventId", eventId ?: JSONObject.NULL)
    }

    companion object {
        fun fromJson(o: JSONObject): AlarmSpec {
            val rings = o.optJSONArray("rings") ?: JSONArray()
            return AlarmSpec(
                id = o.getLong("id"),
                title = o.optString("title", "Despertador").ifBlank { "Despertador" },
                enabled = o.optBoolean("enabled", true),
                recurrence = Recurrence(
                    kind = Recurrence.parseKind(o.optString("repeatKind", "WEEKLY")),
                    daysMask = o.optInt("daysMask", 0),
                    intervalWeeks = o.optInt("intervalWeeks", 2),
                    anchorDate = o.nullableString("anchorDate")?.let {
                        runCatching { LocalDate.parse(it) }.getOrNull()
                    },
                    ordinalMask = o.optInt("ordinalMask", 0),
                    // O bit 31 ("último dia") deixa o número negativo, ou acima de
                    // Int.MAX se vier sem sinal: ler como Long e truncar cobre os dois.
                    monthDaysMask = o.optLong("monthDaysMask", 0L).toInt(),
                ),
                rings = (0 until rings.length()).map { i ->
                    val r = rings.getJSONObject(i)
                    RingSpec(
                        hour = r.getInt("hour"),
                        minute = r.getInt("minute"),
                        dayOffset = r.optInt("dayOffset", 0),
                        role = r.optString("role", "time"),
                    )
                },
                skipNextFireAt = o.nullableLong("skipNextFireAt"),
                soundUri = o.nullableString("soundUri"),
                soundLabel = o.nullableString("soundLabel"),
                volumePercent = o.optInt("volumePercent", 100),
                escalateVolume = o.optBoolean("escalateVolume", true),
                vibrate = o.optBoolean("vibrate", true),
                snoozeMinutes = o.optInt("snoozeMinutes", 5).coerceAtLeast(1),
                maxSnoozes = o.optInt("maxSnoozes", 3).coerceAtLeast(0),
                eventId = o.nullableLong("eventId"),
            )
        }
    }
}

/** Uma soneca em curso: quantas já foram e quando volta a tocar. */
data class SnoozeState(
    val alarmId: Long,
    val ringIndex: Int,
    val snoozesUsed: Int,
    val until: Long,
)

/**
 * Onde o motor guarda o que precisa sobreviver ao processo: o retrato dos
 * despertadores, as sonecas em curso e as mudanças que o JS ainda não viu.
 *
 * `SharedPreferences` com `commit()`: escrita atômica (o Android grava num arquivo de
 * backup e troca), segura entre threads do mesmo processo, e sem nenhuma dependência.
 * O volume é de dezenas de despertadores — um banco aqui seria cerimônia.
 */
class AlarmStore(context: Context) {

    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    // --------------------------------------------------------------- despertadores

    fun all(): List<AlarmSpec> = synchronized(LOCK) {
        val raw = prefs.getString(KEY_ALARMS, null) ?: return emptyList()
        runCatching {
            val array = JSONArray(raw)
            (0 until array.length()).map { AlarmSpec.fromJson(array.getJSONObject(it)) }
        }.getOrDefault(emptyList())
    }

    fun get(id: Long): AlarmSpec? = all().firstOrNull { it.id == id }

    fun replaceAll(alarms: List<AlarmSpec>) = synchronized(LOCK) {
        val array = JSONArray().apply { alarms.forEach { put(it.toJson()) } }
        prefs.edit().putString(KEY_ALARMS, array.toString()).commit()
    }

    fun remove(id: Long) = synchronized(LOCK) {
        replaceAll(all().filterNot { it.id == id })
    }

    // ------------------------------------------------------------------- sonecas

    fun snoozes(): Map<Long, SnoozeState> = synchronized(LOCK) {
        val raw = prefs.getString(KEY_SNOOZES, null) ?: return emptyMap()
        runCatching {
            val o = JSONObject(raw)
            o.keys().asSequence().associate { key ->
                val s = o.getJSONObject(key)
                key.toLong() to SnoozeState(
                    alarmId = key.toLong(),
                    ringIndex = s.optInt("ringIndex", 0),
                    snoozesUsed = s.optInt("snoozesUsed", 0),
                    until = s.optLong("until", 0L),
                )
            }
        }.getOrDefault(emptyMap())
    }

    fun snooze(alarmId: Long): SnoozeState? = snoozes()[alarmId]

    fun putSnooze(state: SnoozeState) = synchronized(LOCK) {
        writeSnoozes(snoozes() + (state.alarmId to state))
    }

    fun clearSnooze(alarmId: Long) = synchronized(LOCK) {
        val current = snoozes()
        if (alarmId in current) writeSnoozes(current - alarmId)
    }

    private fun writeSnoozes(map: Map<Long, SnoozeState>) {
        val o = JSONObject()
        map.values.forEach {
            o.put(it.alarmId.toString(), JSONObject().apply {
                put("ringIndex", it.ringIndex)
                put("snoozesUsed", it.snoozesUsed)
                put("until", it.until)
            })
        }
        prefs.edit().putString(KEY_SNOOZES, o.toString()).commit()
    }

    // ------------------------------------------------------- mudanças para o JS

    /**
     * Registra algo que o nativo decidiu sozinho e que o banco do app precisa refletir.
     * Hoje só existe um tipo: o despertador de uma vez só que cumpriu o papel.
     */
    fun queueChange(type: String, alarmId: Long) = synchronized(LOCK) {
        val array = runCatching { JSONArray(prefs.getString(KEY_CHANGES, "[]")) }.getOrDefault(JSONArray())
        array.put(JSONObject().apply {
            put("type", type)
            put("alarmId", alarmId)
            put("at", System.currentTimeMillis())
        })
        prefs.edit().putString(KEY_CHANGES, array.toString()).commit()
    }

    /** Devolve e esvazia a fila. */
    fun drainChanges(): List<Map<String, Any>> = synchronized(LOCK) {
        val raw = prefs.getString(KEY_CHANGES, "[]") ?: "[]"
        prefs.edit().remove(KEY_CHANGES).commit()
        runCatching {
            val array = JSONArray(raw)
            (0 until array.length()).map {
                val o = array.getJSONObject(it)
                mapOf(
                    "type" to o.getString("type"),
                    "alarmId" to o.getLong("alarmId").toDouble(),
                    "at" to o.getLong("at").toDouble(),
                )
            }
        }.getOrDefault(emptyList())
    }

    private companion object {
        const val PREFS = "hora_engine"
        const val KEY_ALARMS = "alarms"
        const val KEY_SNOOZES = "snoozes"
        const val KEY_CHANGES = "changes"
        val LOCK = Any()
    }
}

private fun JSONObject.nullableString(key: String): String? =
    if (!has(key) || isNull(key)) null else optString(key).takeIf { it.isNotEmpty() }

private fun JSONObject.nullableLong(key: String): Long? =
    if (!has(key) || isNull(key)) null else optLong(key)
