package pl.nextsteppro.climbing.infrastructure.mail;

import org.jspecify.annotations.Nullable;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import pl.nextsteppro.climbing.config.AppConfig;
import pl.nextsteppro.climbing.domain.event.Event;
import pl.nextsteppro.climbing.domain.timeslot.TimeSlot;
import pl.nextsteppro.climbing.domain.trainingrequest.ProposedTerm;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;

import static pl.nextsteppro.climbing.infrastructure.mail.MailHtml.esc;

/**
 * The invitation mail for a seat held by name, slot or event, always sent by an admin's click
 * (see "Miejsca na zaproszenie" in CLAUDE.md). When the invitation answers the client's own
 * proposal at other hours, it says so. Split out of {@link MailService}.
 */
@Service
public class InvitationMailService {

    private final MailDispatcher mailDispatcher;
    private final MessageService msg;
    private final String siteUrl;

    public InvitationMailService(MailDispatcher mailDispatcher, AppConfig appConfig, MessageService msg) {
        this.mailDispatcher = mailDispatcher;
        this.msg = msg;
        this.siteUrl = appConfig.getSiteUrl();
    }

    @Async("mailExecutor")
    public void sendSlotInvitationNotification(User user, TimeSlot slot, @Nullable String displayTitle,
                                               @Nullable ProposedTerm movedFrom) {
        String lang = user.getPreferredLanguage();
        String title = displayTitle != null ? displayTitle : "Next Step Pro Climbing";
        String googleUrl = CalendarUtils.buildGoogleCalendarUrl(title, slot.getDate(), null, slot.getStartTime(), slot.getEndTime(), null);
        byte[] ics = CalendarUtils.buildIcsFile(CalendarUtils.slotUid(slot.getId()), title, slot.getDate(), null, slot.getStartTime(), slot.getEndTime(), null, null);

        String subject = msg.getForLang("email.invitation.slot.subject", lang);
        String bookUrl = siteUrl + "/calendar?date=" + slot.getDate() + "&slot=" + slot.getId();
        String detailsBox = """
                            %s
                            <p><strong>%s</strong> %s</p>
                            <p><strong>%s</strong> %s - %s</p>
            """.formatted(
            displayTitle != null
                ? "<p><strong>%s</strong> %s</p>".formatted(msg.getForLang("email.slot.title.label", lang), esc(displayTitle))
                : "",
            msg.getForLang("email.reservation.date", lang), slot.getDate().format(MailHtml.DATE),
            msg.getForLang("email.reservation.time", lang), slot.getStartTime().format(MailHtml.TIME), slot.getEndTime().format(MailHtml.TIME)
        );
        String body = buildInvitationBody(lang, user, msg.getForLang("email.invitation.slot.body", lang), movedFrom, detailsBox, bookUrl, googleUrl);
        sendEmail(user.getEmail(), subject, body, ics);
    }

    @Async("mailExecutor")
    public void sendEventInvitationNotification(User user, Event event, @Nullable ProposedTerm movedFrom) {
        String lang = user.getPreferredLanguage();
        String googleUrl = CalendarUtils.buildGoogleCalendarUrl(event.getTitle(), event.getStartDate(), event.getEndDate(), event.getStartTime(), event.getEndTime(), event.getLocation());
        byte[] ics = CalendarUtils.buildIcsFile(CalendarUtils.eventUid(event.getId()), event.getTitle(), event.getStartDate(), event.getEndDate(), event.getStartTime(), event.getEndTime(), event.getLocation(), event.getDescription());

        String subject = msg.getForLang("email.invitation.event.subject", lang);
        String bookUrl = siteUrl + "/calendar?date=" + event.getStartDate();
        String locationLine = event.getLocation() != null
            ? "<p><strong>%s</strong> %s</p>".formatted(msg.getForLang("email.invitation.location", lang), esc(event.getLocation()))
            : "";
        String detailsBox = """
                            <p><strong>%s</strong> %s</p>
                            <p><strong>%s</strong> %s - %s</p>
                            %s
            """.formatted(
            msg.getForLang("email.event.reservation.event", lang), esc(event.getTitle()),
            msg.getForLang("email.event.reservation.dates", lang), event.getStartDate().format(MailHtml.DATE), event.getEndDate().format(MailHtml.DATE),
            locationLine
        );
        String body = buildInvitationBody(lang, user, msg.getForLang("email.invitation.event.body", lang), movedFrom, detailsBox, bookUrl, googleUrl);
        sendEmail(user.getEmail(), subject, body, ics);
    }

    /**
     * ⚠️ The entry answering a client's proposal can sit at other hours than they asked for, and the
     * mail is the one place they reach without logging in. Said above the details, in amber, so the
     * term they typed themselves cannot be what they read into the box below.
     */
    private String buildInvitationBody(String lang, User user, String intro, @Nullable ProposedTerm movedFrom,
                                       String detailsBox, String bookUrl, String googleCalendarUrl) {
        String movedNotice = movedFrom == null ? "" : """
                        <div style="background: #fffbeb; border: 1px solid #f59e0b; padding: 14px 16px; border-radius: 8px; margin-bottom: 16px; color: #78350f;">
                            %s
                        </div>
            """.formatted(msg.getForLang("email.invitation.moved", lang,
                movedFrom.date().format(MailHtml.DATE),
                movedFrom.startTime().format(MailHtml.TIME),
                movedFrom.endTime().format(MailHtml.TIME)));
        return MailHtml.lightPage("""
                    <div style="padding: 30px;">
                        <h2 style="color: #312e2b; margin-top: 0;">%s</h2>
                        <p style="color: #333;">%s</p>
                        %s
                        <div style="background: #f1f5f9; border: 1px solid #cbd5e1; padding: 20px; border-radius: 8px;">
                            %s
                        </div>
                        <div style="margin-top: 20px; text-align: center;">
                            <a href="%s" style="display: inline-block; padding: 12px 28px; background: #334155; color: white; text-decoration: none; border-radius: 8px; font-size: 15px; font-weight: bold;">%s</a>
                        </div>
                        %s
                        <p style="margin-top: 20px; color: #333;">%s</p>
                        <p style="color: #666; font-size: 14px;">%s</p>
                    </div>
            """).formatted(
            siteUrl,
            msg.getForLang("email.invitation.greeting", lang, esc(user.getFirstName())),
            intro,
            movedNotice,
            detailsBox,
            bookUrl,
            msg.getForLang("email.invitation.cta", lang),
            MailHtml.calendarSection(msg, lang, googleCalendarUrl),
            msg.getForLang("email.see.you", lang),
            msg.getForLang("email.reservation.team", lang)
        );
    }

    private void sendEmail(String to, String subject, String body, @Nullable byte[] icsAttachment) {
        mailDispatcher.sendHtml(to, subject, body, icsAttachment);
    }
}
