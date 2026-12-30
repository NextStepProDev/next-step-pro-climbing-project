package pl.nextsteppro.climbing.config;

import org.jspecify.annotations.Nullable;
import org.springframework.boot.jackson.JacksonComponent;
import org.springframework.format.FormatterRegistry;
import pl.nextsteppro.climbing.infrastructure.i18n.LocalizedMessage;
import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.ext.javatime.deser.LocalDateDeserializer;

import java.time.LocalDate;
import java.time.YearMonth;

/**
 * Dates a client may send, in a URL and in a body alike: years 1900 to 2199.
 *
 * <p>{@code +999999999-12-31} is a valid ISO date. It overflowed the first {@code plusDays} or the
 * column it was compared with, and came back as a 500 (or a 409) for plain nonsense. Decided in one
 * place because every endpoint taking a date had the same hole.
 */
final class ClientDates {

    private static final int FIRST_YEAR = 1900;
    private static final int LAST_YEAR = 2199;

    private ClientDates() {}

    private static boolean isPlausible(int year) {
        return year >= FIRST_YEAR && year <= LAST_YEAR;
    }

    /**
     * Registered last, so they also win over the parsers behind {@code @DateTimeFormat}. A refusal
     * surfaces as a type mismatch, which is already a 400.
     */
    static void register(FormatterRegistry registry) {
        registry.addConverter(String.class, LocalDate.class, text -> {
            if (text.isBlank()) return null;
            LocalDate date = LocalDate.parse(text.trim());
            if (!isPlausible(date.getYear())) throw new LocalizedMessage.Rejected("error.bad.request");
            return date;
        });
        registry.addConverter(String.class, YearMonth.class, text -> {
            if (text.isBlank()) return null;
            YearMonth month = YearMonth.parse(text.trim());
            if (!isPlausible(month.getYear())) throw new LocalizedMessage.Rejected("error.bad.request");
            return month;
        });
    }

    @JacksonComponent
    static class BodyDate extends ValueDeserializer<LocalDate> {
        @Override
        public @Nullable LocalDate deserialize(JsonParser parser, DeserializationContext context) {
            LocalDate date = LocalDateDeserializer.INSTANCE.deserialize(parser, context);
            if (date != null && !isPlausible(date.getYear())) {
                return (LocalDate) context.handleWeirdStringValue(LocalDate.class, date.toString(), "Date out of range");
            }
            return date;
        }
    }
}
