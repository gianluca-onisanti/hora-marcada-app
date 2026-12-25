package dev.gianluca.horamarcada.hora.core

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.time.temporal.TemporalAdjusters

/**
 * Como um despertador se repete. Porte do `Recurrence.kt` do Alvorada, e o espelho de
 * `src/core/recurrence.ts`: os dois lados rodam os mesmos casos de
 * `shared/recurrence-fixtures.json`, e uma divergência entre eles é um bug.
 *
 * Puro: dada uma data, a recorrência responde sim ou não.
 */
enum class RepeatKind { WEEKLY, WEEK_INTERVAL, MONTHLY_ORDINAL, MONTHLY_DAYS, ONCE }

/** Dias da semana: bit 0 = segunda … bit 6 = domingo (`DayOfWeek.value - 1`). */
object DayMask {
    const val NONE = 0
    const val EVERY_DAY = 0b1111111

    fun bitOf(day: DayOfWeek): Int = 1 shl (day.value - 1)
    fun contains(mask: Int, day: DayOfWeek): Boolean = mask and bitOf(day) != 0
}

/** Bits 0..4 = 1ª a 5ª ocorrência do dia da semana no mês; bit 5 = a última. */
object OrdinalMask {
    const val NONE = 0
    const val LAST = 1 shl 5

    fun contains(mask: Int, index: Int): Boolean = mask and (1 shl index) != 0
    fun hasLast(mask: Int): Boolean = mask and LAST != 0
    fun ordinalOf(date: LocalDate): Int = (date.dayOfMonth - 1) / 7
    fun isLastOfMonth(date: LocalDate): Boolean = date.plusWeeks(1).month != date.month
    fun matches(mask: Int, date: LocalDate): Boolean =
        contains(mask, ordinalOf(date)) || (hasLast(mask) && isLastOfMonth(date))
}

/** Bits 0..30 = dias 1..31; bit 31 = o último dia do mês (o `Int` fica negativo). */
object MonthDayMask {
    const val NONE = 0
    const val LAST_DAY = 1 shl 31

    fun contains(mask: Int, day: Int): Boolean = mask and (1 shl (day - 1)) != 0
    fun hasLastDay(mask: Int): Boolean = mask and LAST_DAY != 0
    fun matches(mask: Int, date: LocalDate): Boolean =
        contains(mask, date.dayOfMonth) ||
            (hasLastDay(mask) && date.dayOfMonth == date.lengthOfMonth())
}

data class Recurrence(
    val kind: RepeatKind = RepeatKind.WEEKLY,
    val daysMask: Int = DayMask.NONE,
    val intervalWeeks: Int = 2,
    /** Fase de [RepeatKind.WEEK_INTERVAL], ou a data única de [RepeatKind.ONCE]. */
    val anchorDate: LocalDate? = null,
    val ordinalMask: Int = OrdinalMask.NONE,
    val monthDaysMask: Int = MonthDayMask.NONE,
) {
    val canFire: Boolean
        get() = when (kind) {
            RepeatKind.WEEKLY -> daysMask != DayMask.NONE
            RepeatKind.WEEK_INTERVAL -> daysMask != DayMask.NONE && intervalWeeks >= 1
            RepeatKind.MONTHLY_ORDINAL -> daysMask != DayMask.NONE && ordinalMask != OrdinalMask.NONE
            RepeatKind.MONTHLY_DAYS -> monthDaysMask != MonthDayMask.NONE
            RepeatKind.ONCE -> anchorDate != null
        }

    val isOneShot: Boolean get() = kind == RepeatKind.ONCE

    fun matches(date: LocalDate): Boolean = when (kind) {
        RepeatKind.WEEKLY -> DayMask.contains(daysMask, date.dayOfWeek)
        RepeatKind.ONCE -> date == anchorDate
        RepeatKind.WEEK_INTERVAL ->
            DayMask.contains(daysMask, date.dayOfWeek) && weekPhase(date) == 0L
        RepeatKind.MONTHLY_ORDINAL ->
            DayMask.contains(daysMask, date.dayOfWeek) && OrdinalMask.matches(ordinalMask, date)
        RepeatKind.MONTHLY_DAYS -> MonthDayMask.matches(monthDaysMask, date)
    }

    /** Semanas entre as segundas-feiras da âncora e da data, módulo o intervalo. */
    private fun weekPhase(date: LocalDate): Long {
        val monday = TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)
        val anchorMonday = (anchorDate ?: DEFAULT_ANCHOR).with(monday)
        val weeks = ChronoUnit.WEEKS.between(anchorMonday, date.with(monday))
        return Math.floorMod(weeks, intervalWeeks.coerceAtLeast(1).toLong())
    }

    companion object {
        val DEFAULT_ANCHOR: LocalDate = LocalDate.of(2024, 1, 1)

        fun parseKind(raw: String?): RepeatKind =
            runCatching { RepeatKind.valueOf(raw ?: "WEEKLY") }.getOrDefault(RepeatKind.WEEKLY)
    }
}
