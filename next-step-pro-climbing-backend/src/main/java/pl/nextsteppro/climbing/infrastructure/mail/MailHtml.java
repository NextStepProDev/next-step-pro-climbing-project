package pl.nextsteppro.climbing.infrastructure.mail;

import org.jspecify.annotations.Nullable;
import org.springframework.web.util.HtmlUtils;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;

import java.nio.charset.StandardCharsets;
import java.time.format.DateTimeFormatter;

/**
 * Pieces every mail template shares. Each used to live as a private copy in up to five services,
 * and the copies had drifted: {@code esc} came in two variants, one turning {@code ó} into
 * {@code &oacute;} and one leaving it alone.
 */
public final class MailHtml {

    /** How a date reads in a mail body — every template uses this one. */
    public static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd.MM.yyyy");
    /** How a time reads in a mail body. */
    public static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm");

    private MailHtml() {}

    /**
     * Escapes a value a person typed (a name, a title, a comment) for the HTML body. Only the
     * characters HTML needs are touched; letters stay letters ({@code ó}, not {@code &oacute;}),
     * as everywhere else in this codebase.
     *
     * <p>Body only, never the subject: the subject is plain text, where an entity is shown as
     * typed. Templates call it through a static import, which is what {@code
     * MailEscapesUserDataTest} looks for.
     */
    public static String esc(@Nullable String value) {
        return value == null ? "" : HtmlUtils.htmlEscape(value, StandardCharsets.UTF_8.name());
    }

    /** The "add to calendar" box under a booking mail: a Google Calendar link plus the ICS hint. */
    public static String calendarSection(MessageService msg, String lang, String googleCalendarUrl) {
        return """
                        <div style="margin-top: 16px; padding: 14px 20px; background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 8px; text-align: center;">
                            <p style="margin: 0 0 8px 0; font-size: 14px; color: #334155; font-weight: bold;">%s</p>
                            <a href="%s" target="_blank" style="display: inline-block; padding: 8px 20px; background: #334155; color: white; text-decoration: none; border-radius: 6px; font-size: 14px; font-weight: 500;">📅 Google Calendar</a>
                            <p style="margin: 10px 0 0 0; font-size: 12px; color: #64748b;">%s</p>
                        </div>
            """.formatted(
            msg.getForLang("email.calendar.title", lang),
            googleCalendarUrl,
            msg.getForLang("email.calendar.ics.hint", lang)
        );
    }
}
