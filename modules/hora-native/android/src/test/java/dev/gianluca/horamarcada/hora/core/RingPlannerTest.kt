package dev.gianluca.horamarcada.hora.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneId
import java.time.ZonedDateTime

class RingPlannerTest {

    private val zone = ZoneId.of("America/Sao_Paulo")
    private fun at(hour: Int, minute: Int, day: Int = 24): Long =
        ZonedDateTime.of(2026, 12, day, hour, minute, 0, 0, zone).toInstant().toEpochMilli()

    private fun entry(
        alarmId: Long = 1,
        title: String = "Acordar",
        snoozeMinutes: Int = 5,
        snoozesUsed: Int = 0,
        maxSnoozes: Int = 3,
        nextRingAt: Long? = null,
        ringIndex: Int = 0,
    ) = RingEntry(alarmId, ringIndex, title, null, snoozeMinutes, snoozesUsed, maxSnoozes, nextRingAt)

    // ------------------------------------------------------------- soneca x próximo

    @Test fun `soneca normal sem próximo horário por perto`() {
        val d = RingPlanner.decideSnooze(entry(), at(6, 30), at(7, 30))
        assertEquals(SnoozeDecision.Schedule(at(6, 35)), d)
    }

    @Test fun `soneca que terminaria exatamente no próximo horário cede a vez`() {
        val d = RingPlanner.decideSnooze(entry(), at(6, 35), at(6, 40))
        assertEquals(SnoozeDecision.YieldToNext(at(6, 40)), d)
    }

    @Test fun `soneca terminando 1 min antes do próximo cede a vez`() {
        val d = RingPlanner.decideSnooze(entry(), at(6, 34), at(6, 40))
        assertEquals(SnoozeDecision.YieldToNext(at(6, 40)), d)
    }

    @Test fun `soneca terminando 3 min antes do próximo é agendada`() {
        val d = RingPlanner.decideSnooze(entry(), at(6, 32), at(6, 40))
        assertEquals(SnoozeDecision.Schedule(at(6, 37)), d)
    }

    @Test fun `soneca longa que passaria do próximo horário cede a vez`() {
        val d = RingPlanner.decideSnooze(entry(snoozeMinutes = 30), at(6, 30), at(6, 40))
        assertEquals(SnoozeDecision.YieldToNext(at(6, 40)), d)
    }

    @Test fun `último horário do dia, próximo só amanhã, soneca normal`() {
        val d = RingPlanner.decideSnooze(entry(), at(6, 50), at(6, 30, day = 25))
        assertEquals(SnoozeDecision.Schedule(at(6, 55)), d)
    }

    @Test fun `sem soneca sobrando é desligado`() {
        val d = RingPlanner.decideSnooze(entry(snoozesUsed = 3), at(6, 30), null)
        assertEquals(SnoozeDecision.Exhausted, d)
        assertEquals(SnoozeDecision.Exhausted, RingPlanner.decideSnooze(entry(maxSnoozes = 0), at(6, 30), null))
    }

    // ------------------------------------------------------------------- sessão

    @Test fun `primeiro disparo começa a sessão e o som`() {
        val a = RingPlanner.absorb(null, entry(), at(6, 30))
        assertTrue(a.startSound)
        assertEquals(listOf(1L), a.session.entries.map { it.alarmId })
    }

    @Test fun `mesmo despertador disparando de novo troca a entrada e não recomeça o som`() {
        val first = RingPlanner.absorb(null, entry(snoozesUsed = 2, ringIndex = 0), at(6, 38)).session
        val a = RingPlanner.absorb(first, entry(snoozesUsed = 0, ringIndex = 1), at(6, 40))
        assertFalse(a.startSound)
        assertEquals(1, a.session.entries.size)
        assertEquals(1, a.session.primary.ringIndex)
        assertEquals(0, a.session.primary.snoozesUsed)
    }

    @Test fun `despertador diferente entra na mesma sessão`() {
        val first = RingPlanner.absorb(null, entry(), at(7, 0)).session
        val a = RingPlanner.absorb(first, entry(alarmId = 2, title = "Remédio"), at(7, 0))
        assertFalse(a.startSound)
        assertEquals("Acordar", a.session.title)
        assertEquals(listOf("Remédio"), a.session.others)
        assertEquals("Acordar + Remédio", a.session.fullTitle)
        assertEquals(setOf(1L, 2L), a.session.alarmIds)
    }

    @Test fun `sessão com um esgotado ainda adia, e o rótulo vem de quem pode adiar`() {
        val session = RingSession(
            listOf(
                entry(alarmId = 1, snoozesUsed = 3),
                entry(alarmId = 2, title = "Remédio", snoozeMinutes = 10, maxSnoozes = 2),
            ),
            at(7, 0),
        )
        assertTrue(session.canSnooze)
        assertEquals("Soneca 10 min · restam 2", session.snoozeLabel(at(7, 0), zone))
    }

    @Test fun `rótulo mostra até quando o próximo horário assume`() {
        val session = RingSession(listOf(entry(nextRingAt = at(6, 40))), at(6, 35))
        assertEquals("Soneca até 06:40", session.snoozeLabel(at(6, 35), zone))
        val last = RingSession(listOf(entry(snoozesUsed = 2, nextRingAt = at(9, 0))), at(6, 30))
        assertEquals("Soneca 5 min · última", last.snoozeLabel(at(6, 30), zone))
    }

    @Test fun `ninguém com soneca, sem rótulo`() {
        val session = RingSession(listOf(entry(maxSnoozes = 0)), at(7, 0))
        assertFalse(session.canSnooze)
        assertNull(session.snoozeLabel(at(7, 0), zone))
    }

    @Test fun `tirar um da sessão deixa os outros, tirar o último acaba`() {
        val session = RingSession(listOf(entry(alarmId = 1), entry(alarmId = 2, title = "Remédio")), at(7, 0))
        assertEquals(listOf(2L), session.without(1)?.entries?.map { it.alarmId })
        assertNull(session.without(1)?.without(2))
    }

    // ------------------------------------------------------------- boot / reagendar

    @Test fun `soneca guardada volta se o próximo horário está longe`() {
        assertTrue(RingPlanner.keepRestoredSnooze(at(6, 35), at(7, 0)))
        assertTrue(RingPlanner.keepRestoredSnooze(at(6, 35), null))
    }

    @Test fun `soneca guardada que o próximo horário alcançou não volta`() {
        assertFalse(RingPlanner.keepRestoredSnooze(at(6, 39), at(6, 40)))
        assertFalse(RingPlanner.keepRestoredSnooze(at(6, 45), at(6, 40)))
    }
}
