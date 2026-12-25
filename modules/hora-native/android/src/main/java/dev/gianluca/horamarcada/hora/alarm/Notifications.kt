package dev.gianluca.horamarcada.hora.alarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import dev.gianluca.horamarcada.hora.R

object Notifications {

    /** Canal do despertador tocando. Mudar as configurações dele exige um id novo. */
    const val CHANNEL_ALARM = "hora_alarm_v1"

    /** Barra de progresso do download. Importância baixa: não deve interromper nada. */
    const val CHANNEL_DOWNLOAD = "hora_download_v1"

    /**
     * O canal do alarme é mudo de propósito: quem toca é o `AlarmSoundPlayer`, com
     * `USAGE_ALARM`. Um canal com som tocaria por cima, e não fura o silencioso.
     * Importância alta é o que habilita o full-screen intent.
     */
    fun ensureChannels(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_ALARM,
                context.getString(R.string.hora_channel_alarm_name),
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = context.getString(R.string.hora_channel_alarm_desc)
                setSound(null, null)
                enableVibration(false)
                setShowBadge(false)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
        )
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_DOWNLOAD,
                context.getString(R.string.hora_channel_download_name),
                NotificationManager.IMPORTANCE_LOW,
            ).apply {
                description = context.getString(R.string.hora_channel_download_desc)
                setShowBadge(false)
            }
        )
    }

    /**
     * Notificação do serviço em foreground. O full-screen intent abre a tela por cima do
     * bloqueio; com o aparelho em uso ele vira um heads-up, que é o certo para não
     * sequestrar a tela. Os botões são a saída de quem fechou a tela com o som tocando.
     */
    fun buildAlarmNotification(
        context: Context,
        title: String,
        body: String,
        /** O texto do botão de soneca, já com a regra do próximo horário; `null` = sem soneca. */
        snoozeLabel: String?,
    ): Notification {
        val fullScreen = PendingIntent.getActivity(
            context,
            AlarmContract.RequestCode.fullScreen(),
            Intent(context, AlarmActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val builder = Notification.Builder(context, CHANNEL_ALARM)
            .setSmallIcon(R.drawable.hora_ic_alarm)
            .setContentTitle(title)
            .setContentText(body)
            .setCategory(Notification.CATEGORY_ALARM)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(fullScreen)
            .setFullScreenIntent(fullScreen, true)
            .setVisibility(Notification.VISIBILITY_PUBLIC)

        if (snoozeLabel != null) {
            builder.addAction(
                action(
                    context,
                    R.drawable.hora_ic_snooze,
                    snoozeLabel,
                    AlarmContract.ACTION_SNOOZE,
                    AlarmContract.RequestCode.notificationSnooze(),
                )
            )
        }
        builder.addAction(
            action(
                context,
                R.drawable.hora_ic_alarm_off,
                "Desligar",
                AlarmContract.ACTION_DISMISS,
                AlarmContract.RequestCode.notificationDismiss(),
            )
        )
        return builder.build()
    }

    /** Direto ao serviço: quando o botão aparece, ele está vivo e em foreground. */
    private fun action(
        context: Context,
        icon: Int,
        title: String,
        serviceAction: String,
        requestCode: Int,
    ): Notification.Action {
        val pending = PendingIntent.getService(
            context,
            requestCode,
            Intent(context, AlarmService::class.java).setAction(serviceAction),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return Notification.Action.Builder(Icon.createWithResource(context, icon), title, pending).build()
    }
}
