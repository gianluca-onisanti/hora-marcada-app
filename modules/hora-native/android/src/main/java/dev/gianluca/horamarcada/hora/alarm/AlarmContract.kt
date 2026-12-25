package dev.gianluca.horamarcada.hora.alarm

/** Por que o aparelho está tocando agora. */
enum class AlarmMode {
    /** Toque agendado. */
    WAKE,

    /** Volta de uma soneca. */
    SNOOZE,

    /** Disparo manual do Diagnóstico. Não mexe em nenhum despertador. */
    TEST,
}

object AlarmContract {
    const val ACTION_FIRE = "dev.gianluca.horamarcada.action.FIRE"
    const val ACTION_STOP = "dev.gianluca.horamarcada.action.STOP"
    const val ACTION_SNOOZE = "dev.gianluca.horamarcada.action.SNOOZE"
    const val ACTION_DISMISS = "dev.gianluca.horamarcada.action.DISMISS"

    const val EXTRA_ALARM_ID = "alarmId"
    const val EXTRA_RING_INDEX = "ringIndex"
    const val EXTRA_FIRE_AT = "fireAt"
    const val EXTRA_MODE = "mode"

    const val NO_ID = -1L

    /**
     * Request codes estáveis entre execuções: é assim que se cancela, depois de um
     * reboot, o que foi agendado antes dele. `id * 10 + tipo` separa os espaços.
     */
    object RequestCode {
        private const val TYPE_WAKE = 1
        private const val TYPE_SNOOZE = 2
        private const val TYPE_SHOW = 4
        private const val TYPE_TEST = 5

        fun wake(alarmId: Long): Int = (alarmId * 10 + TYPE_WAKE).toInt()
        fun snooze(alarmId: Long): Int = (alarmId * 10 + TYPE_SNOOZE).toInt()
        fun show(alarmId: Long): Int = (alarmId * 10 + TYPE_SHOW).toInt()
        fun test(): Int = TYPE_TEST

        /** Fora do espaço `id * 10 + tipo`, para nenhum id colidir com os botões. */
        fun notificationSnooze(): Int = Int.MAX_VALUE - 1
        fun notificationDismiss(): Int = Int.MAX_VALUE - 2
        fun fullScreen(): Int = Int.MAX_VALUE - 3
    }

    /** Só toca um despertador por vez, então um id basta. */
    const val FOREGROUND_NOTIFICATION_ID = 1001

    /** Um toque que chegou com o aparelho desligado e que ainda vale a pena tocar. */
    const val LATE_SNOOZE_GRACE_MS = 10 * 60_000L
}
