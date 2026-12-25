package dev.gianluca.horamarcada.hora.alarm

import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import dev.gianluca.horamarcada.hora.core.RingEntry
import dev.gianluca.horamarcada.hora.core.RingPlanner
import dev.gianluca.horamarcada.hora.core.RingSession
import dev.gianluca.horamarcada.hora.core.SnoozeDecision
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.time.Instant
import java.time.ZoneId

/**
 * Dono do despertador enquanto ele toca: segura os wake locks, o som e a notificação de
 * full-screen intent. É um serviço em foreground porque é a única forma de o sistema
 * garantir que o processo não morre no meio do toque. Porte do Alvorada, sem missões.
 */
class AlarmService : Service() {

    private lateinit var player: AlarmSoundPlayer
    private lateinit var scheduler: AlarmScheduler
    private val handler = Handler(Looper.getMainLooper())
    private var wakeLock: PowerManager.WakeLock? = null
    private var screenLock: PowerManager.WakeLock? = null
    private val autoSilence = Runnable { onAutoSilence() }

    override fun onCreate() {
        super.onCreate()
        player = AlarmSoundPlayer(this)
        scheduler = AlarmScheduler(applicationContext)
        Notifications.ensureChannels(this)
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            AlarmContract.ACTION_SNOOZE -> handleSnooze()
            AlarmContract.ACTION_DISMISS -> handleDismiss()
            AlarmContract.ACTION_STOP -> handleStop(intent.getLongExtra(AlarmContract.EXTRA_ALARM_ID, AlarmContract.NO_ID))
            AlarmContract.ACTION_FIRE -> handleFire(intent)
            else -> if (_state.value == null) shutdown()
        }
        return START_NOT_STICKY
    }

    // ------------------------------------------------------------------ disparo

    private fun handleFire(intent: Intent) {
        // Nos primeiros segundos, antes de qualquer outra coisa: startForegroundService
        // sem startForeground rápido derruba o processo. Com uma sessão já tocando, a
        // notificação dela continua (o goForeground só troca o conteúdo depois).
        val ongoing = _state.value
        goForeground(ongoing?.fullTitle ?: "Despertador", ongoing?.subtitle ?: "Tocando…", snoozeLabel = null)
        acquireWakeLocks()

        val mode = runCatching { AlarmMode.valueOf(intent.getStringExtra(AlarmContract.EXTRA_MODE) ?: "") }
            .getOrDefault(AlarmMode.WAKE)
        val alarmId = intent.getLongExtra(AlarmContract.EXTRA_ALARM_ID, AlarmContract.NO_ID)
        val ringIndex = intent.getIntExtra(AlarmContract.EXTRA_RING_INDEX, 0)
        val fireAt = intent.getLongExtra(AlarmContract.EXTRA_FIRE_AT, System.currentTimeMillis())

        if (mode == AlarmMode.TEST) {
            join(
                RingEntry(
                    alarmId = AlarmContract.NO_ID,
                    ringIndex = 0,
                    title = "Alarme de teste",
                    role = null,
                    snoozeMinutes = 0,
                    snoozesUsed = 0,
                    maxSnoozes = 0,
                    nextRingAt = null,
                    isTest = true,
                ),
                soundUri = null,
                volumePercent = 100,
                escalate = false,
                vibrate = true,
            )
            return
        }

        val alarm = scheduler.store.get(alarmId)
        if (alarm == null || !alarm.enabled) {
            Log.w(TAG, "Despertador $alarmId não existe mais ou está desligado — ignorando")
            scheduler.dropSnooze(alarmId)
            stopIfIdle()
            return
        }

        val snoozesUsed: Int
        val nextRingAt: Long?
        if (mode == AlarmMode.WAKE) {
            // Rede de segurança: o toque pulado nem deveria ter sido agendado.
            if (alarm.skipNextFireAt == fireAt) {
                scheduler.scheduleNext(alarm, zoned(fireAt))
                stopIfIdle()
                return
            }
            // Um toque novo zera a soneca do anterior, e o próximo já fica de pé agora:
            // se este tocar até o fim sozinho, o de amanhã continua agendado.
            scheduler.dropSnooze(alarm.id)
            nextRingAt = scheduler.scheduleNext(alarm, zoned(maxOf(fireAt, System.currentTimeMillis()))).nextFireAt
            snoozesUsed = 0
        } else {
            snoozesUsed = scheduler.store.snooze(alarm.id)?.snoozesUsed ?: 0
            nextRingAt = scheduler.outlookOf(alarm).next?.at
        }

        join(
            RingEntry(
                alarmId = alarm.id,
                ringIndex = ringIndex,
                title = alarm.title,
                role = alarm.rings.getOrNull(ringIndex)?.role,
                snoozeMinutes = alarm.snoozeMinutes,
                snoozesUsed = snoozesUsed,
                maxSnoozes = alarm.maxSnoozes,
                nextRingAt = nextRingAt,
            ),
            soundUri = alarm.soundUri?.let(Uri::parse),
            volumePercent = alarm.volumePercent,
            escalate = alarm.escalateVolume,
            vibrate = alarm.vibrate,
        )
    }

    /**
     * Põe o disparo na sessão (ver [RingPlanner.absorb]). O som só começa se não havia
     * nada tocando; quem chega depois entra na mesma tela, com o som que já toca.
     */
    private fun join(entry: RingEntry, soundUri: Uri?, volumePercent: Int, escalate: Boolean, vibrate: Boolean) {
        val absorbed = RingPlanner.absorb(_state.value, entry, System.currentTimeMillis())
        _state.value = absorbed.session
        updateNotification(absorbed.session)
        if (absorbed.startSound) player.start(soundUri, volumePercent, escalate, vibrate)
        // Quem acabou de entrar também tem direito aos cinco minutos inteiros.
        handler.removeCallbacks(autoSilence)
        handler.postDelayed(autoSilence, AUTO_SILENCE_MS)
        launchAlarmScreen(fresh = absorbed.startSound)
    }

    // ------------------------------------------------------------------- ações

    /**
     * Cada um da sessão com a sua soneca: agenda, cede a vez ao próximo horário dele
     * (ver [RingPlanner.decideSnooze]) ou, sem soneca sobrando, desliga.
     */
    private fun handleSnooze() {
        val session = _state.value ?: run { shutdown(); return }
        if (!session.canSnooze) {
            Log.i(TAG, "Soneca negada: ninguém na sessão tem soneca sobrando")
            return
        }
        val now = System.currentTimeMillis()
        val finished = mutableListOf<RingEntry>()
        session.entries.forEach { entry ->
            if (entry.isTest) return@forEach
            // O próximo horário de agora, não o de quando tocou: o despertador pode ter
            // sido editado no meio do toque.
            val next = scheduler.store.get(entry.alarmId)?.let { scheduler.outlookOf(it).next?.at }
            when (val decision = RingPlanner.decideSnooze(entry, now, next)) {
                is SnoozeDecision.Schedule -> {
                    scheduler.store.putSnooze(
                        SnoozeState(entry.alarmId, entry.ringIndex, entry.snoozesUsed + 1, decision.until)
                    )
                    scheduler.scheduleSnooze(entry.alarmId, entry.ringIndex, decision.until)
                }
                is SnoozeDecision.YieldToNext -> {
                    Log.i(TAG, "Soneca de ${entry.alarmId} cede a vez ao horário de ${decision.nextAt}")
                    scheduler.dropSnooze(entry.alarmId)
                }
                SnoozeDecision.Exhausted -> finished += entry
            }
        }
        shutdown()
        finished.forEach(::finishRing)
        HoraEvents.emit(AlarmScheduler.CHANGE_SNOOZE)
    }

    private fun handleDismiss() {
        val session = _state.value ?: run { shutdown(); return }
        shutdown()
        session.entries.forEach(::finishRing)
    }

    /**
     * Um despertador foi desligado ou apagado no app enquanto tocava: sai da sessão.
     * Se era o único, a sessão acaba; senão, os outros continuam tocando.
     */
    private fun handleStop(alarmId: Long) {
        val session = _state.value ?: run { shutdown(); return }
        val rest = if (alarmId == AlarmContract.NO_ID) null else session.without(alarmId)
        if (rest == null) {
            shutdown()
        } else {
            _state.value = rest
            updateNotification(rest)
        }
    }

    /**
     * Ninguém atendeu em cinco minutos. Encerra em vez de tocar para sempre — bateria e
     * vizinhos — e conta como desligado: a soneca não é dada de presente.
     */
    private fun onAutoSilence() {
        val session = _state.value
        Log.i(TAG, "Silenciado automaticamente após ${AUTO_SILENCE_MS / 60_000} min")
        shutdown()
        session?.entries?.forEach(::finishRing)
    }

    /**
     * O fim de um toque sem soneca: some a soneca registrada e, se era o último toque
     * de um despertador de uma vez só, ele se apaga. Roda depois de a sessão acabar,
     * senão o despertador ainda pareceria estar tocando.
     */
    private fun finishRing(entry: RingEntry) {
        if (entry.isTest) return
        scheduler.dropSnooze(entry.alarmId)
        scheduler.consumeIfSpent(entry.alarmId)
        HoraEvents.emit("dismiss")
    }

    /** Um disparo que não vai tocar: só encerra o serviço se nada mais estiver tocando. */
    private fun stopIfIdle() {
        val session = _state.value
        if (session == null) shutdown() else updateNotification(session)
    }

    // -------------------------------------------------------------------- infra

    private fun goForeground(title: String, body: String, snoozeLabel: String?) {
        startForeground(
            AlarmContract.FOREGROUND_NOTIFICATION_ID,
            Notifications.buildAlarmNotification(this, title, body, snoozeLabel),
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK,
        )
    }

    private fun updateNotification(session: RingSession) {
        getSystemService(NotificationManager::class.java).notify(
            AlarmContract.FOREGROUND_NOTIFICATION_ID,
            Notifications.buildAlarmNotification(
                this,
                session.fullTitle,
                session.subtitle ?: "Tocando…",
                session.snoozeLabel(System.currentTimeMillis(), ZoneId.systemDefault()),
            ),
        )
    }

    /**
     * O full-screen intent já abre a tela com o aparelho bloqueado. Desbloqueado e em
     * uso, ele vira só um heads-up — então tenta também o start direto, que a allowlist
     * de quem acabou de receber um alarme exato costuma permitir.
     */
    private fun launchAlarmScreen(fresh: Boolean) {
        // Quem entra numa sessão já aberta só traz a tela para a frente: recriar a
        // tela que já está lá daria um piscar à toa.
        val flags = if (fresh) Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
        else Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
        runCatching {
            startActivity(Intent(this, AlarmActivity::class.java).addFlags(flags))
        }.onFailure { Log.w(TAG, "Start direto bloqueado; seguindo pelo full-screen intent", it) }
    }

    /**
     * Dois locks: o parcial segura a CPU; o de tela com `ACQUIRE_CAUSES_WAKEUP` é o que
     * acende o display em Doze profundo. `SCREEN_BRIGHT_WAKE_LOCK` é depreciado, mas a
     * substituta (`FLAG_KEEP_SCREEN_ON`) só mantém acesa uma tela que já está acesa.
     */
    private fun acquireWakeLocks() {
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        if (wakeLock?.isHeld != true) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, WAKE_LOCK_TAG).apply {
                setReferenceCounted(false)
                acquire(AUTO_SILENCE_MS + 60_000L)
            }
        }
        if (screenLock?.isHeld != true) {
            @Suppress("DEPRECATION")
            screenLock = pm.newWakeLock(
                PowerManager.SCREEN_BRIGHT_WAKE_LOCK or
                    PowerManager.ACQUIRE_CAUSES_WAKEUP or
                    PowerManager.ON_AFTER_RELEASE,
                SCREEN_LOCK_TAG,
            ).apply {
                setReferenceCounted(false)
                acquire(AUTO_SILENCE_MS + 60_000L)
            }
        }
    }

    private fun releaseWakeLocks() {
        wakeLock?.let { if (it.isHeld) it.release() }
        wakeLock = null
        screenLock?.let { if (it.isHeld) it.release() }
        screenLock = null
    }

    private fun shutdown() {
        handler.removeCallbacks(autoSilence)
        player.stop()
        _state.value = null
        releaseWakeLocks()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        handler.removeCallbacks(autoSilence)
        player.stop()
        releaseWakeLocks()
        _state.value = null
        super.onDestroy()
    }

    private fun zoned(millis: Long) = Instant.ofEpochMilli(millis).atZone(ZoneId.systemDefault())

    companion object {
        private const val TAG = "AlarmService"
        private const val WAKE_LOCK_TAG = "horamarcada:alarm"
        private const val SCREEN_LOCK_TAG = "horamarcada:alarm-screen"
        private const val AUTO_SILENCE_MS = 5 * 60_000L

        private val _state = MutableStateFlow<RingSession?>(null)

        /** Fonte de verdade da tela do alarme. `null` = nada tocando. */
        val state: StateFlow<RingSession?> = _state.asStateFlow()

        /** Os despertadores tocando agora (vários, quando tocam juntos). */
        fun ringingAlarmIds(): Set<Long> = _state.value?.alarmIds ?: emptySet()

        /** Tira o despertador da sessão, se ele estiver tocando (foi desligado ou apagado). */
        fun stopIfRinging(context: Context, alarmId: Long) {
            if (alarmId !in ringingAlarmIds()) return
            runCatching {
                context.startService(
                    Intent(context, AlarmService::class.java)
                        .setAction(AlarmContract.ACTION_STOP)
                        .putExtra(AlarmContract.EXTRA_ALARM_ID, alarmId)
                )
            }.onFailure { Log.w(TAG, "Não consegui mandar STOP ao serviço", it) }
        }

        fun snooze(context: Context) = send(context, AlarmContract.ACTION_SNOOZE)

        fun dismiss(context: Context) = send(context, AlarmContract.ACTION_DISMISS)

        private fun send(context: Context, action: String) {
            runCatching {
                context.startService(Intent(context, AlarmService::class.java).setAction(action))
            }.onFailure { Log.w(TAG, "Não consegui mandar $action ao serviço", it) }
        }
    }
}
