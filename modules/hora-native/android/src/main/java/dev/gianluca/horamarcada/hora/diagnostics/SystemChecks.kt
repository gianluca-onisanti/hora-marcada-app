package dev.gianluca.horamarcada.hora.diagnostics

import android.app.AlarmManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import dev.gianluca.horamarcada.hora.alarm.Notifications

/**
 * Tudo o que pode fazer um despertador não tocar sem que o app perceba, numa resposta
 * só. Cada item vem com o lugar das configurações que conserta ele.
 */
object SystemChecks {

    fun run(context: Context): Map<String, Any?> {
        Notifications.ensureChannels(context)
        val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val notifications = context.getSystemService(NotificationManager::class.java)
        val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager

        val channel = notifications.getNotificationChannel(Notifications.CHANNEL_ALARM)
        val next = alarms.nextAlarmClock

        return mapOf(
            "exactAlarm" to (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()),
            "notifications" to notifications.areNotificationsEnabled(),
            "fullScreenIntent" to (
                Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE ||
                    notifications.canUseFullScreenIntent()
                ),
            "alarmChannel" to (channel != null && channel.importance >= NotificationManager.IMPORTANCE_HIGH),
            "batteryUnrestricted" to power.isIgnoringBatteryOptimizations(context.packageName),
            "alarmVolume" to audio.getStreamVolume(AudioManager.STREAM_ALARM),
            "alarmVolumeMax" to audio.getStreamMaxVolume(AudioManager.STREAM_ALARM),
            "manufacturer" to Build.MANUFACTURER.orEmpty(),
            "model" to Build.MODEL.orEmpty(),
            "sdk" to Build.VERSION.SDK_INT,
            // O que o sistema acha que é o próximo despertador do aparelho, de qualquer app.
            "systemNextAlarmAt" to next?.triggerTime?.toDouble(),
            "systemNextAlarmIsOurs" to (next?.showIntent?.creatorPackage == context.packageName),
        )
    }

    /** Abre a tela de configurações que conserta o item [kind] de [run]. */
    fun open(context: Context, kind: String) {
        val pkg = Uri.parse("package:${context.packageName}")
        val intent = when (kind) {
            "exactAlarm" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg)
            } else {
                null
            }

            "notifications" -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)

            "fullScreenIntent" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg)
            } else {
                null
            }

            "alarmChannel" -> Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                .putExtra(Settings.EXTRA_CHANNEL_ID, Notifications.CHANNEL_ALARM)

            // A lista pede a isenção direto, numa caixa de diálogo do sistema; a página
            // geral de bateria é o que sobra quando o fabricante esconde esse diálogo.
            "batteryUnrestricted" -> Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg)

            "alarmVolume" -> Intent(Settings.ACTION_SOUND_SETTINGS)

            else -> null
        } ?: Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)

        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { context.startActivity(intent) }.getOrElse {
            context.startActivity(
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
        }
    }
}
