package dev.gianluca.horamarcada.hora.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import dev.gianluca.horamarcada.hora.core.FireOutlook
import dev.gianluca.horamarcada.hora.core.NextFireCalculator
import dev.gianluca.horamarcada.hora.core.RingPlanner
import java.time.ZonedDateTime

/** O que o motor agendou para um despertador, para o JS conferir contra a conta dele. */
data class ScheduleResult(val alarmId: Long, val nextFireAt: Long?, val ringIndex: Int?, val skippedAt: Long?)

/**
 * Avisa o JS de que algo mudou do lado nativo (um despertador único que se apagou, uma
 * soneca que começou). O módulo pendura aqui o envio do evento enquanto o JS escuta.
 */
object HoraEvents {
    @Volatile var listener: ((String) -> Unit)? = null

    fun emit(kind: String) {
        runCatching { listener?.invoke(kind) }
    }
}

/**
 * Ponto único de agendamento: nada mais fala com o `AlarmManager`.
 *
 * Tudo usa `setAlarmClock`, o único caminho isento do Doze — o sistema nunca adia esses
 * disparos, e ainda mostra o ícone de despertador na barra de status.
 */
class AlarmScheduler(private val context: Context) {

    private val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val store = AlarmStore(context)

    fun canScheduleExact(): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) alarmManager.canScheduleExactAlarms() else true

    fun outlookOf(alarm: AlarmSpec, from: ZonedDateTime = NextFireCalculator.now()): FireOutlook =
        NextFireCalculator.outlook(alarm.ringTimes, alarm.recurrence, from, alarm.skipNextFireAt)

    // ------------------------------------------------------------------ agendamento

    /**
     * Agenda o próximo toque, já descontado o pulo: o toque pulado simplesmente não tem
     * agendamento. Um reboot no meio do pulo reconstrói o mesmo estado sozinho.
     */
    fun scheduleNext(alarm: AlarmSpec, from: ZonedDateTime = NextFireCalculator.now()): ScheduleResult {
        cancelWake(alarm.id)
        if (!alarm.enabled) return ScheduleResult(alarm.id, null, null, null)
        val outlook = outlookOf(alarm, from)
        val next = outlook.next
        if (next != null) {
            setExact(
                triggerAt = next.at,
                operation = firePendingIntent(
                    requestCode = AlarmContract.RequestCode.wake(alarm.id),
                    mode = AlarmMode.WAKE,
                    alarmId = alarm.id,
                    ringIndex = next.ringIndex,
                    fireAt = next.at,
                ),
                showRequestCode = AlarmContract.RequestCode.show(alarm.id),
            )
            Log.i(TAG, "Despertador ${alarm.id} agendado para ${next.at} (toque ${next.ringIndex})")
        }
        return ScheduleResult(alarm.id, next?.at, next?.ringIndex, outlook.skipped?.at)
    }

    fun scheduleSnooze(alarmId: Long, ringIndex: Int, triggerAt: Long) {
        setExact(
            triggerAt = triggerAt,
            operation = firePendingIntent(
                requestCode = AlarmContract.RequestCode.snooze(alarmId),
                mode = AlarmMode.SNOOZE,
                alarmId = alarmId,
                ringIndex = ringIndex,
                fireAt = triggerAt,
            ),
            showRequestCode = AlarmContract.RequestCode.show(alarmId),
        )
    }

    fun scheduleTest(delaySeconds: Int): Long {
        val triggerAt = System.currentTimeMillis() + delaySeconds * 1_000L
        setExact(
            triggerAt = triggerAt,
            operation = firePendingIntent(
                requestCode = AlarmContract.RequestCode.test(),
                mode = AlarmMode.TEST,
                alarmId = AlarmContract.NO_ID,
                ringIndex = 0,
                fireAt = triggerAt,
            ),
            showRequestCode = AlarmContract.RequestCode.test(),
        )
        return triggerAt
    }

    fun cancelWake(alarmId: Long) = cancel(AlarmContract.RequestCode.wake(alarmId), AlarmMode.WAKE)

    fun cancelSnooze(alarmId: Long) = cancel(AlarmContract.RequestCode.snooze(alarmId), AlarmMode.SNOOZE)

    /** Tira a soneca do agendamento e do registro. */
    fun dropSnooze(alarmId: Long) {
        cancelSnooze(alarmId)
        store.clearSnooze(alarmId)
    }

    // --------------------------------------------------------------- sincronização

    /**
     * Recebe o retrato novo do JS e deixa o `AlarmManager` igual a ele.
     *
     * Quem sumiu ou foi desligado perde o toque, a soneca e — se estiver tocando agora —
     * o som: desligar um despertador enquanto ele toca tem que calá-lo.
     */
    fun sync(alarms: List<AlarmSpec>): List<ScheduleResult> {
        val previous = store.all().map { it.id }.toSet()
        store.replaceAll(alarms)
        val alive = alarms.filter { it.enabled }.map { it.id }.toSet()

        (previous + alarms.map { it.id }).filterNot { it in alive }.forEach { id ->
            cancelWake(id)
            dropSnooze(id)
            AlarmService.stopIfRinging(context, id)
        }
        return alarms.map { scheduleNext(it) }
    }

    /**
     * Reconstrói tudo depois de reboot, atualização ou mudança de fuso/relógio: os
     * `PendingIntent` do `AlarmManager` não sobrevivem a nada disso.
     */
    fun rescheduleAll(): List<ScheduleResult> {
        val now = System.currentTimeMillis()

        // Sonecas que estavam a caminho. Uma que venceu com o aparelho desligado ainda
        // toca se o atraso for pequeno; depois disso, acordar alguém horas mais tarde
        // por uma soneca esquecida seria pior do que não tocar.
        // E uma que o próximo horário do despertador já alcançou também não volta: ele
        // faz o papel dela (RingPlanner.keepRestoredSnooze).
        store.snoozes().values.forEach { snooze ->
            val alarm = store.get(snooze.alarmId)
            when {
                alarm == null || !alarm.enabled -> dropSnooze(snooze.alarmId)
                !RingPlanner.keepRestoredSnooze(snooze.until, outlookOf(alarm).next?.at) -> dropSnooze(snooze.alarmId)
                snooze.until >= now -> scheduleSnooze(snooze.alarmId, snooze.ringIndex, snooze.until)
                now - snooze.until <= AlarmContract.LATE_SNOOZE_GRACE_MS ->
                    scheduleSnooze(snooze.alarmId, snooze.ringIndex, now + 5_000L)
                else -> dropSnooze(snooze.alarmId)
            }
        }

        store.all().forEach { consumeIfSpent(it.id) }
        val results = store.all().map { scheduleNext(it) }
        Log.i(TAG, "Reagendados ${results.size} despertador(es)")
        return results
    }

    /**
     * A autodestruição do despertador de uma vez só: quando não sobra toque nenhum —
     * nem agendado, nem em soneca, nem tocando agora — ele some, e o JS fica sabendo
     * pela fila. Um alarme único que continuasse na lista desligado viraria entulho.
     */
    fun consumeIfSpent(alarmId: Long) {
        val alarm = store.get(alarmId) ?: return
        if (!alarm.recurrence.isOneShot) return
        // O de um evento fica: o evento continua na agenda como histórico, e o
        // despertador dele é parte dele, não um item próprio.
        if (alarm.eventId != null) return
        if (store.snooze(alarmId) != null) return
        if (alarmId in AlarmService.ringingAlarmIds()) return
        if (outlookOf(alarm).next != null) return

        cancelWake(alarmId)
        store.remove(alarmId)
        store.queueChange(CHANGE_CONSUMED, alarmId)
        HoraEvents.emit(CHANGE_CONSUMED)
        Log.i(TAG, "Despertador único $alarmId cumpriu o papel e se apagou")
    }

    // ------------------------------------------------------------------ internos

    private fun setExact(triggerAt: Long, operation: PendingIntent, showRequestCode: Int) {
        if (canScheduleExact()) {
            alarmManager.setAlarmClock(
                AlarmManager.AlarmClockInfo(triggerAt, showPendingIntent(showRequestCode)),
                operation,
            )
        } else {
            // Sem permissão de alarme exato o sistema pode atrasar alguns minutos.
            // O Diagnóstico avisa; tocar atrasado ainda é melhor do que não tocar.
            Log.w(TAG, "Sem alarme exato: caindo no modo aproximado")
            alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, operation)
        }
    }

    /** O que abre quando se toca no ícone de despertador da barra de status: o app. */
    private fun showPendingIntent(requestCode: Int): PendingIntent {
        val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
            ?: Intent().setPackage(context.packageName)
        return PendingIntent.getActivity(
            context,
            requestCode,
            launch,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun firePendingIntent(
        requestCode: Int,
        mode: AlarmMode,
        alarmId: Long,
        ringIndex: Int,
        fireAt: Long,
    ): PendingIntent {
        val intent = Intent(context, AlarmReceiver::class.java).apply {
            action = AlarmContract.ACTION_FIRE
            putExtra(AlarmContract.EXTRA_MODE, mode.name)
            putExtra(AlarmContract.EXTRA_ALARM_ID, alarmId)
            putExtra(AlarmContract.EXTRA_RING_INDEX, ringIndex)
            putExtra(AlarmContract.EXTRA_FIRE_AT, fireAt)
        }
        return PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    /** O `PendingIntent` casa por request code e ação; os extras não entram na conta. */
    private fun cancel(requestCode: Int, mode: AlarmMode) {
        val pi = firePendingIntent(requestCode, mode, AlarmContract.NO_ID, 0, 0L)
        alarmManager.cancel(pi)
        pi.cancel()
    }

    companion object {
        private const val TAG = "AlarmScheduler"
        const val CHANGE_CONSUMED = "consumed"
        const val CHANGE_SNOOZE = "snooze"
    }
}
