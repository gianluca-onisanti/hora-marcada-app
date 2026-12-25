package dev.gianluca.horamarcada.hora.core

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/**
 * As regras de quem toca junto e de como a soneca convive com os outros horários do
 * mesmo despertador. Puro (sem Android) para ser testado no JUnit; o `AlarmService`
 * só executa o que sai daqui.
 *
 * 1. Soneca perto do próximo horário: se ela terminaria a menos de [MERGE_WINDOW_MS]
 *    do próximo horário do mesmo despertador (ou depois dele), não é agendada — o
 *    próximo horário faz o papel dela.
 * 2. O mesmo despertador disparando de novo enquanto toca só avança o estado; o som
 *    continua.
 * 3. Despertadores diferentes tocando ao mesmo tempo viram uma sessão só: uma tela,
 *    um som; desligar desliga todos, e a soneca adia cada um com a regra 1.
 */

/** Um despertador dentro da sessão de toque. */
data class RingEntry(
    val alarmId: Long,
    val ringIndex: Int,
    val title: String,
    /** `event_start`, `event_end` ou `null` (despertador comum). */
    val role: String?,
    val snoozeMinutes: Int,
    val snoozesUsed: Int,
    val maxSnoozes: Int,
    /** O próximo horário agendado deste despertador, depois deste toque. */
    val nextRingAt: Long?,
    /** O alarme de teste do Diagnóstico: não tem soneca nem mexe em nada. */
    val isTest: Boolean = false,
) {
    val snoozesLeft: Int get() = (maxSnoozes - snoozesUsed).coerceAtLeast(0)
    val canSnooze: Boolean get() = !isTest && snoozesLeft > 0
}

/** Tudo o que está tocando agora. Nunca vazia: sem entradas, não há sessão. */
data class RingSession(val entries: List<RingEntry>, val startedAt: Long) {
    init {
        require(entries.isNotEmpty()) { "Sessão de toque sem ninguém tocando" }
    }

    val primary: RingEntry get() = entries.first()
    val title: String get() = primary.title

    /** Os outros que entraram na sessão, para a linha "+ Remédio". */
    val others: List<String> get() = entries.drop(1).map { it.title }

    /** "Acordar + Remédio": a notificação, que tem uma linha só. */
    val fullTitle: String get() = entries.joinToString(" + ") { it.title }

    val canSnooze: Boolean get() = entries.any { it.canSnooze }
    val isTest: Boolean get() = entries.all { it.isTest }
    val alarmIds: Set<Long> get() = entries.map { it.alarmId }.toSet()

    /** "Início do evento · Soneca 2 de 3", do primeiro da sessão. */
    val subtitle: String?
        get() {
            val first = primary
            if (first.isTest) return "Se você está vendo isto, o despertador funciona."
            return listOfNotNull(
                when (first.role) {
                    "event_start" -> "Início do evento"
                    "event_end" -> "Fim do evento"
                    else -> null
                },
                if (first.snoozesUsed > 0) "Soneca ${first.snoozesUsed} de ${first.maxSnoozes}" else null,
            ).joinToString(" · ").ifBlank { null }
        }

    /**
     * O texto do botão de soneca, ou `null` se ninguém pode adiar. Sai da mesma conta
     * que a ação ([RingPlanner.decideSnooze]), para o botão não prometer o que não faz.
     */
    fun snoozeLabel(now: Long, zone: ZoneId): String? {
        val entry = entries.firstOrNull { it.canSnooze } ?: return null
        return when (val decision = RingPlanner.decideSnooze(entry, now, entry.nextRingAt)) {
            is SnoozeDecision.YieldToNext -> "Soneca até ${CLOCK.format(Instant.ofEpochMilli(decision.nextAt).atZone(zone))}"
            is SnoozeDecision.Schedule ->
                if (entry.snoozesLeft == 1) "Soneca ${entry.snoozeMinutes} min · última"
                else "Soneca ${entry.snoozeMinutes} min · restam ${entry.snoozesLeft}"
            SnoozeDecision.Exhausted -> null
        }
    }

    fun without(alarmId: Long): RingSession? =
        entries.filterNot { it.alarmId == alarmId }.takeIf { it.isNotEmpty() }?.let { copy(entries = it) }

    private companion object {
        val CLOCK: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")
    }
}

/** O que fazer com um despertador quando alguém aperta "Soneca". */
sealed interface SnoozeDecision {
    /** Agendar a soneca para [until]. */
    data class Schedule(val until: Long) : SnoozeDecision

    /** Não agendar: o próximo horário, em [nextAt], faz o papel da soneca. */
    data class YieldToNext(val nextAt: Long) : SnoozeDecision

    /** Sem soneca sobrando: este despertador é desligado. */
    data object Exhausted : SnoozeDecision
}

/** O resultado de um disparo chegando: a sessão nova e se é preciso começar o som. */
data class Absorbed(val session: RingSession, val startSound: Boolean)

object RingPlanner {

    /** Soneca que terminaria a menos disto do próximo horário cede a vez a ele. */
    const val MERGE_WINDOW_MS = 2 * 60_000L

    fun decideSnooze(entry: RingEntry, now: Long, nextRingAt: Long?): SnoozeDecision {
        if (!entry.canSnooze) return SnoozeDecision.Exhausted
        val until = now + entry.snoozeMinutes * 60_000L
        if (nextRingAt != null && nextRingAt < until + MERGE_WINDOW_MS) {
            return SnoozeDecision.YieldToNext(nextRingAt)
        }
        return SnoozeDecision.Schedule(until)
    }

    /**
     * Um disparo chegando. Sem sessão, começa uma (e o som). Com sessão, o mesmo
     * despertador só troca a própria entrada (o horário avançou, ou a soneca voltou);
     * um despertador diferente entra junto. Em nenhum dos dois o som recomeça.
     */
    fun absorb(session: RingSession?, incoming: RingEntry, now: Long): Absorbed {
        if (session == null) return Absorbed(RingSession(listOf(incoming), now), startSound = true)
        val index = session.entries.indexOfFirst { it.alarmId == incoming.alarmId }
        val entries = if (index >= 0) {
            session.entries.toMutableList().also { it[index] = incoming }
        } else {
            session.entries + incoming
        }
        return Absorbed(session.copy(entries = entries), startSound = false)
    }

    /**
     * Uma soneca guardada, ao reagendar tudo (boot, fuso): só volta se o próximo
     * horário do despertador ainda não a tiver alcançado.
     */
    fun keepRestoredSnooze(until: Long, nextRingAt: Long?): Boolean =
        nextRingAt == null || nextRingAt >= until + MERGE_WINDOW_MS
}
