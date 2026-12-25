package dev.gianluca.horamarcada.hora.core

import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime

/** Um horário de toque. [dayOffset] = 1 só no fim de um evento que cruza a meia-noite. */
data class RingTime(val hour: Int, val minute: Int, val dayOffset: Int = 0)

data class NextFire(val at: Long, val ringIndex: Int)

/** O próximo toque de verdade e, se houver, o que está sendo pulado. */
data class FireOutlook(val next: NextFire?, val skipped: NextFire?) {
    companion object {
        val NONE = FireOutlook(null, null)
    }
}

/**
 * Próximo disparo. Espelho de `src/core/nextFire.ts`, e a fonte da verdade de quando
 * o aparelho toca: o JS só usa a cópia dele para desenhar.
 */
object NextFireCalculator {

    /** "Dia 31" pula fevereiro e "5ª sexta" falta por meses: um ano e meio cobre tudo. */
    private const val SCAN_DAYS = 550L

    /**
     * Primeiro instante **estritamente** depois de [from] em que este toque acontece.
     * Estrito: reagendar no exato instante do disparo não pode devolver o mesmo horário.
     *
     * Horário de verão: `atZone` empurra para a frente um horário que não existe
     * (02:30 vira 03:30) — melhor tocar depois do que não tocar.
     */
    fun nextRingFire(ring: RingTime, recurrence: Recurrence, from: ZonedDateTime): ZonedDateTime? {
        if (!recurrence.canFire) return null
        val time = LocalTime.of(ring.hour, ring.minute)
        val offset = ring.dayOffset.toLong()

        if (recurrence.kind == RepeatKind.ONCE) {
            val date = recurrence.anchorDate ?: return null
            val single = date.plusDays(offset).atTime(time).atZone(from.zone)
            return if (single.isAfter(from)) single else null
        }

        // Começa [offset] dias antes: o fim de um evento de ontem pode ser hoje.
        val start = from.toLocalDate().minusDays(offset)
        for (i in 0L..SCAN_DAYS) {
            val occurrence = start.plusDays(i)
            if (!recurrence.matches(occurrence)) continue
            val candidate = occurrence.plusDays(offset).atTime(time).atZone(from.zone)
            if (candidate.isAfter(from)) return candidate
        }
        return null
    }

    /** O toque mais cedo de todos. Empate fica com o primeiro. */
    fun nextAlarmFire(rings: List<RingTime>, recurrence: Recurrence, from: ZonedDateTime): NextFire? {
        var best: NextFire? = null
        rings.forEachIndexed { index, ring ->
            val at = nextRingFire(ring, recurrence, from)?.toInstant()?.toEpochMilli() ?: return@forEachIndexed
            if (best == null || at < best!!.at) best = NextFire(at, index)
        }
        return best
    }

    /**
     * "Desligar só a próxima": [skipFireAt] só vale se bater **exatamente** com o próximo
     * toque. É o que faz o pulo caducar sozinho quando o horário passa ou o despertador
     * muda, sem ninguém precisar lembrar de limpá-lo.
     */
    fun outlook(
        rings: List<RingTime>,
        recurrence: Recurrence,
        from: ZonedDateTime,
        skipFireAt: Long?,
    ): FireOutlook {
        val first = nextAlarmFire(rings, recurrence, from) ?: return FireOutlook.NONE
        if (skipFireAt == null || skipFireAt != first.at) return FireOutlook(first, null)
        val after = nextAlarmFire(rings, recurrence, Instant.ofEpochMilli(first.at).atZone(from.zone))
        return FireOutlook(after, first)
    }

    fun now(): ZonedDateTime = ZonedDateTime.now(ZoneId.systemDefault())
}
