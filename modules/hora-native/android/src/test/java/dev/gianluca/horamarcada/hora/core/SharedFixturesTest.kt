package dev.gianluca.horamarcada.hora.core

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/**
 * Roda `shared/recurrence-fixtures.json`, os mesmos casos do Jest. Se o Kotlin e o TS
 * discordarem, a agenda desenha um horário e o aparelho toca em outro.
 *
 * Aqui o fuso é por caso (`ZoneId`), e não do processo como no Jest.
 */
class SharedFixturesTest {

    private val fixtures: JSONObject by lazy {
        val path = System.getProperty("fixtures") ?: "../../../shared/recurrence-fixtures.json"
        JSONObject(File(path).readText())
    }

    @Test
    fun matches() {
        val cases = fixtures.getJSONArray("matches")
        for (i in 0 until cases.length()) {
            val c = cases.getJSONObject(i)
            val r = recurrenceOf(c.getJSONObject("recurrence"))
            c.getJSONArray("yes").strings().forEach {
                assertEquals("${c.getString("name")}: $it", true, r.matches(LocalDate.parse(it)))
            }
            c.getJSONArray("no").strings().forEach {
                assertEquals("${c.getString("name")}: $it", false, r.matches(LocalDate.parse(it)))
            }
        }
    }

    @Test
    fun nextFire() {
        val cases = fixtures.getJSONArray("nextFire")
        for (i in 0 until cases.length()) {
            val c = cases.getJSONObject(i)
            val name = c.getString("name")
            val zone = ZoneId.of(c.getString("zone"))
            val rings = c.getJSONArray("rings").let { a ->
                (0 until a.length()).map {
                    val r = a.getJSONObject(it)
                    RingTime(r.getInt("hour"), r.getInt("minute"), r.optInt("dayOffset", 0))
                }
            }
            val from = LocalDateTime.parse(c.getString("from")).atZone(zone)
            val skip = c.optString("skipFireAt", "").takeIf { it.isNotEmpty() && it != "null" }
                ?.let { LocalDateTime.parse(it).atZone(zone).toInstant().toEpochMilli() }

            val result = NextFireCalculator.outlook(rings, recurrenceOf(c.getJSONObject("recurrence")), from, skip)

            assertEquals(name, c.nullable("expected"), format(result.next?.at, zone))
            if (c.has("expectedRing")) assertEquals(name, c.getInt("expectedRing"), result.next?.ringIndex)
            if (c.has("expectedSkipped")) {
                assertEquals(name, c.nullable("expectedSkipped"), format(result.skipped?.at, zone))
            }
        }
    }

    private fun recurrenceOf(o: JSONObject) = Recurrence(
        kind = RepeatKind.valueOf(o.getString("repeatKind")),
        daysMask = o.optInt("daysMask", 0),
        intervalWeeks = o.optInt("intervalWeeks", 2),
        anchorDate = o.nullable("anchorDate")?.let(LocalDate::parse),
        ordinalMask = o.optInt("ordinalMask", 0),
        monthDaysMask = o.optLong("monthDaysMask", 0L).toInt(),
    )

    private fun format(at: Long?, zone: ZoneId): String? =
        at?.let { Instant.ofEpochMilli(it).atZone(zone).format(FORMAT) }

    private fun JSONObject.nullable(key: String): String? =
        if (!has(key) || isNull(key)) null else getString(key)

    private fun JSONArray.strings(): List<String> = (0 until length()).map { getString(it) }

    private companion object {
        val FORMAT: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm")
    }
}
