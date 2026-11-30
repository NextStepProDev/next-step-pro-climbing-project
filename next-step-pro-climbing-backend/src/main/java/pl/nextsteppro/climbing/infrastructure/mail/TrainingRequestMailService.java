package pl.nextsteppro.climbing.infrastructure.mail;

import org.jspecify.annotations.Nullable;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import pl.nextsteppro.climbing.config.AdminEmailConfig;
import pl.nextsteppro.climbing.config.AppConfig;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;

import java.time.LocalDate;
import java.time.LocalTime;

import static pl.nextsteppro.climbing.infrastructure.mail.MailHtml.esc;

/**
 * Mail about a proposed term: the admin hears that one arrived, the client hears that it was
 * turned down. Acceptance sends nothing here — the client learns of it from the invitation
 * ({@link InvitationMailService}). Split out of {@link MailService}.
 */
@Service
public class TrainingRequestMailService {

    private static final String ADMIN_LANG = "pl";

    private final MailDispatcher mailDispatcher;
    private final AppConfig appConfig;
    private final AdminEmailConfig adminEmailConfig;
    private final MessageService msg;
    private final String siteUrl;

    public TrainingRequestMailService(MailDispatcher mailDispatcher, AppConfig appConfig,
                                      AdminEmailConfig adminEmailConfig, MessageService msg) {
        this.mailDispatcher = mailDispatcher;
        this.appConfig = appConfig;
        this.adminEmailConfig = adminEmailConfig;
        this.msg = msg;
        this.siteUrl = appConfig.getSiteUrl();
    }

    @Async("mailExecutor")
    public void sendTrainingRequestAdminNotification(User user, LocalDate date, LocalTime startTime,
                                                     LocalTime endTime, int participants,
                                                     @Nullable String comment, @Nullable String courseTitle,
                                                     boolean inWindow) {
        String subject = msg.getForLang("email.admin.training.request.subject", ADMIN_LANG, user.getFullName());
        String body = buildTrainingRequestAdminBody(user, date, startTime, endTime, participants, comment, courseTitle, inWindow);
        sendToAdmins(subject, body);
    }

    @Async("mailExecutor")
    public void sendTrainingRequestRejectedNotification(User user, LocalDate date, LocalTime startTime,
                                                        LocalTime endTime, @Nullable String note) {
        if (!user.isEmailNotificationsEnabled()) return;
        String lang = user.getPreferredLanguage();
        String subject = msg.getForLang("email.training.request.rejected.subject", lang);
        String body = buildTrainingRequestRejectedBody(lang, user, date, startTime, endTime, note);
        sendEmail(user.getEmail(), subject, body, null);
    }

    private String buildTrainingRequestAdminBody(User user, LocalDate date, LocalTime startTime,
                                                 LocalTime endTime, int participants,
                                                 @Nullable String comment, @Nullable String courseTitle, boolean inWindow) {
        // comment is already escaped by TrainingRequest.sanitizeComment — do not escape twice
        String commentLine = (comment != null && !comment.isBlank())
            ? "<p><strong>%s</strong> %s</p>".formatted(msg.getForLang("email.admin.comment", ADMIN_LANG), comment)
            : "";
        String courseLine = courseTitle != null
            ? "<p><strong>%s</strong> %s</p>".formatted(msg.getForLang("email.admin.training.request.course", ADMIN_LANG), esc(courseTitle))
            : "";
        String windowBadge = inWindow
            ? """
              <div style="margin-bottom: 16px; padding: 10px 14px; background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 8px; color: #334155; font-size: 14px; font-weight: bold;">%s</div>
              """.formatted(msg.getForLang("email.admin.training.request.window.badge", ADMIN_LANG))
            : "";
        return MailHtml.lightPage("""
                    <div style="padding: 30px;">
                        <h2 style="color: #312e2b; margin-top: 0;">%s</h2>
                        %s
                        <div style="background: #f5f5f5; padding: 20px; border-radius: 8px;">
                            <p><strong>%s</strong> %s</p>
                            <p><strong>%s</strong> %s</p>
                            <p><strong>%s</strong> %s</p>
                            <p><strong>%s</strong> %s</p>
                            <p><strong>%s</strong> %s - %s</p>
                            <p><strong>%s</strong> %d</p>
                            %s
                            %s
                        </div>
                        <div style="margin-top: 20px; text-align: center;">
                            <a href="%s" style="display: inline-block; padding: 12px 28px; background: #334155; color: white; text-decoration: none; border-radius: 8px; font-size: 15px; font-weight: bold;">%s</a>
                        </div>
                    </div>
            """).formatted(
            siteUrl,
            msg.getForLang("email.admin.training.request.title", ADMIN_LANG),
            windowBadge,
            msg.getForLang("email.admin.client", ADMIN_LANG), esc(user.getFullName()),
            msg.getForLang("email.admin.email", ADMIN_LANG), esc(user.getEmail()),
            msg.getForLang("email.admin.phone", ADMIN_LANG), esc(user.getPhone()),
            msg.getForLang("email.admin.date", ADMIN_LANG), date.format(MailHtml.DATE),
            msg.getForLang("email.admin.time", ADMIN_LANG), startTime.format(MailHtml.TIME), endTime.format(MailHtml.TIME),
            msg.getForLang("email.admin.participants", ADMIN_LANG), participants,
            courseLine,
            commentLine,
            siteUrl + "/admin/requests",
            msg.getForLang("email.admin.training.request.cta", ADMIN_LANG)
        );
    }

    private String buildTrainingRequestRejectedBody(String lang, User user, LocalDate date,
                                                    LocalTime startTime, LocalTime endTime,
                                                    @Nullable String note) {
        String noteSection = (note != null && !note.isBlank())
            ? """
              <p style="margin-top: 16px; margin-bottom: 4px; color: #333;"><strong>%s</strong></p>
              <p style="margin: 0; color: #333;">%s</p>
              """.formatted(msg.getForLang("email.training.request.rejected.note", lang), esc(note))
            : "";
        return MailHtml.lightPage("""
                    <div style="padding: 30px;">
                        <h2 style="color: #312e2b; margin-top: 0;">%s</h2>
                        <p style="color: #333;">%s</p>
                        <div style="background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; padding: 20px; border-radius: 8px;">
                            <p style="margin: 0 0 8px 0;"><strong>%s</strong> %s</p>
                            <p style="margin: 0;"><strong>%s</strong> %s - %s</p>
                        </div>
                        %s
                        <p style="margin-top: 20px; color: #333;">%s</p>
                        <p style="color: #666; font-size: 14px;">%s</p>
                    </div>
            """).formatted(
            siteUrl,
            msg.getForLang("email.training.request.rejected.greeting", lang, esc(user.getFirstName())),
            msg.getForLang("email.training.request.rejected.body", lang),
            msg.getForLang("email.reservation.date", lang), date.format(MailHtml.DATE),
            msg.getForLang("email.reservation.time", lang), startTime.format(MailHtml.TIME), endTime.format(MailHtml.TIME),
            noteSection,
            msg.getForLang("email.training.request.rejected.closing", lang),
            msg.getForLang("email.reservation.team", lang)
        );
    }

    private void sendToAdmins(String subject, String body) {
        for (String adminEmail : AdminRecipients.resolve(adminEmailConfig, appConfig)) {
            mailDispatcher.sendHtml(adminEmail, subject, body, null);
        }
    }

    private void sendEmail(String to, String subject, String body, @Nullable byte[] icsAttachment) {
        mailDispatcher.sendHtml(to, subject, body, icsAttachment);
    }
}
