package pl.nextsteppro.climbing.api;

import io.jsonwebtoken.JwtException;
import jakarta.validation.ConstraintViolation;
import org.jspecify.annotations.Nullable;
import org.springframework.validation.FieldError;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpMediaTypeNotAcceptableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.springframework.web.util.DisconnectedClientHelper;
import pl.nextsteppro.climbing.api.auth.EmailNotVerifiedException;
import pl.nextsteppro.climbing.infrastructure.i18n.LocalizedMessage;
import pl.nextsteppro.climbing.infrastructure.i18n.MessageService;

import java.time.Instant;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);
    private final MessageService messageService;

    public GlobalExceptionHandler(MessageService messageService) {
        this.messageService = messageService;
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ErrorResponse> handleIllegalArgument(IllegalArgumentException ex) {
        log.warn("Bad request: {}", oneLine(ex.getMessage()));
        return ResponseEntity.badRequest()
            .body(new ErrorResponse("BAD_REQUEST", replyText(ex), Instant.now()));
    }

    /** A {@link LocalizedMessage} carries a key; everything else already carries translated text. */
    private String replyText(RuntimeException ex) {
        return ex instanceof LocalizedMessage localized
            ? messageService.get(localized.messageKey(), localized.messageArgs())
            : ex.getMessage();
    }

    /**
     * Still a 409, but named. Sign-in refused for an unconfirmed address is the one conflict the
     * page can act on — it can offer a new confirmation link right where the error appears — and a
     * shared {@code CONFLICT} code left the client nothing to recognise it by but the message text,
     * in three languages. Declared above the {@link IllegalStateException} handler it narrows;
     * Spring dispatches on the most specific type regardless of order, the placement is for readers.
     */
    @ExceptionHandler(EmailNotVerifiedException.class)
    public ResponseEntity<ErrorResponse> handleEmailNotVerified(EmailNotVerifiedException ex) {
        log.warn("Login refused, address not confirmed: {}", oneLine(ex.getMessage()));
        return ResponseEntity.status(HttpStatus.CONFLICT)
            .body(new ErrorResponse("EMAIL_NOT_VERIFIED", ex.getMessage(), Instant.now()));
    }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<ErrorResponse> handleIllegalState(IllegalStateException ex) {
        log.warn("Conflict: {}", oneLine(ex.getMessage()));
        return ResponseEntity.status(HttpStatus.CONFLICT)
            .body(new ErrorResponse("CONFLICT", replyText(ex), Instant.now()));
    }

    /**
     * A losing race on a unique index is a CONFLICT, not a server fault: two tabs writing the
     * same weigh-in day used to surface as a 500. Kept at log level ERROR on purpose — a
     * violation that is NOT a benign race (a broken FK, a missing NOT NULL) still has to be
     * loud in the logs, only the status code was wrong.
     */
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ErrorResponse> handleDataIntegrity(DataIntegrityViolationException ex) {
        // ERROR on purpose (a broken FK must be loud) — but not the raw exception: Postgres puts
        // the offending VALUES in it ("Key (email)=(ola@…) already exists"), and the register race
        // reaches this handler with somebody's address.
        log.error("Data integrity violation: {}", oneLine(redactKeyValues(rootMessage(ex))));
        return ResponseEntity.status(HttpStatus.CONFLICT)
            .body(new ErrorResponse("CONFLICT", messageService.get("error.conflict"), Instant.now()));
    }

    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    public ResponseEntity<ErrorResponse> handleOptimisticLock(ObjectOptimisticLockingFailureException ex) {
        log.warn("Concurrent modification: {}", oneLine(ex.getMessage()));
        return ResponseEntity.status(HttpStatus.CONFLICT)
            .body(new ErrorResponse("CONFLICT", messageService.get("training.calendar.conflict"), Instant.now()));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> handleValidation(MethodArgumentNotValidException ex) {
        // The raw field name never reaches the response: it is a Java identifier (for @AssertTrue it is
        // the method name, e.g. "sameDayTimeRangeValid"). The log keeps it for diagnosis.
        String message = ex.getBindingResult().getFieldErrors().stream()
            .map(this::validationSentence)
            .distinct()
            .collect(Collectors.joining(". "));

        log.warn("Validation failed: {}", ex.getBindingResult().getFieldErrors().stream()
            .map(e -> oneLine(e.getField() + ": " + e.getDefaultMessage()))
            .collect(Collectors.joining(", ")));
        return ResponseEntity.badRequest()
            .body(new ErrorResponse("VALIDATION_ERROR", message, Instant.now()));
    }

    /**
     * A constraint with its own message ({@code @AssertTrue(message = "{validation...}")}) is already a
     * full sentence. A bare constraint ({@code @NotBlank}) resolves to a fragment ("must not be blank")
     * from the bundle, so it gets the field's human label in front: "Title: must not be blank".
     */
    private String validationSentence(FieldError error) {
        String text = Objects.requireNonNullElse(error.getDefaultMessage(), "");
        if (!isDefaultConstraintMessage(error)) {
            return text;
        }
        String label = messageService.find("validation.field." + leafName(error.getField()));
        if (label == null) {
            return capitalize(text);
        }
        return label + ": " + text;
    }

    private static boolean isDefaultConstraintMessage(FieldError error) {
        if (!error.contains(ConstraintViolation.class)) {
            return false;
        }
        ConstraintViolation<?> violation = error.unwrap(ConstraintViolation.class);
        return violation.getMessageTemplate().startsWith("{jakarta.validation.constraints.");
    }

    /** {@code participants[0].firstName} → {@code firstName}. */
    private static String leafName(String field) {
        String leaf = field.substring(field.lastIndexOf('.') + 1);
        int bracket = leaf.indexOf('[');
        return bracket >= 0 ? leaf.substring(0, bracket) : leaf;
    }

    private static String capitalize(String text) {
        return text.isEmpty() ? text : text.substring(0, 1).toUpperCase(Locale.ROOT) + text.substring(1);
    }

    @ExceptionHandler(JwtException.class)
    public ResponseEntity<ErrorResponse> handleJwtException(JwtException ex) {
        log.warn("JWT error: {}", oneLine(ex.getMessage()));
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
            .body(new ErrorResponse("UNAUTHORIZED", messageService.get("error.invalid.token"), Instant.now()));
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ErrorResponse> handleAccessDenied(AccessDeniedException ex) {
        log.warn("Access denied: {}", oneLine(ex.getMessage()));
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
            .body(new ErrorResponse("FORBIDDEN", messageService.get("error.forbidden"), Instant.now()));
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ErrorResponse> handleMaxUploadSize(MaxUploadSizeExceededException ex) {
        log.warn("Upload size exceeded: {}", oneLine(ex.getMessage()));
        return ResponseEntity.status(HttpStatus.CONTENT_TOO_LARGE)
            .body(new ErrorResponse("PAYLOAD_TOO_LARGE", messageService.get("file.too.large"), Instant.now()));
    }

    /**
     * A path variable or query parameter that will not convert — {@code /ascents/nie-uuid},
     * {@code ?terrain=SPACE}, {@code ?date=wczoraj}. The client sent nonsense, so this is a 400.
     *
     * <p>Without this handler it fell through to the catch-all: a 500 and an ERROR with a stack
     * trace, from a request the server understood perfectly well and was right to refuse. Same
     * reasoning as {@code NoResourceFoundException} below — a scanner probing URLs must not be
     * able to fill the log with false alarms, or real errors stop being findable.
     *
     * <p>The reply carries a generic message on purpose: the exception text names the target type
     * and echoes the offending value, and neither belongs in an HTTP response.
     */
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ErrorResponse> handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
        log.warn("Unconvertible parameter '{}': {}", ex.getName(), oneLine(ex.getMessage()));
        return ResponseEntity.badRequest()
            .body(new ErrorResponse("BAD_REQUEST", messageService.get("error.bad.request"), Instant.now()));
    }

    /**
     * A body that is not readable at all: malformed JSON, a value of the wrong JSON type, or an
     * enum constant that does not exist ({@code "grade": "FR_99Z"}). Bean Validation never gets
     * to run on these, so they used to surface as a 500.
     */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ErrorResponse> handleUnreadableBody(HttpMessageNotReadableException ex) {
        log.warn("Unreadable request body: {}", oneLine(ex.getMessage()));
        return ResponseEntity.badRequest()
            .body(new ErrorResponse("BAD_REQUEST", messageService.get("error.bad.request"), Instant.now()));
    }

    /**
     * The same class of mistake as the two above, arriving through the three remaining doors
     * Spring models with their own exception types. All three used to fall through to the
     * catch-all: a 500 with a full stack trace at ERROR level, for a request the server
     * understood perfectly well and was right to refuse.
     *
     * <ul>
     *   <li>{@code MissingServletRequestPartException} — a multipart part is absent. Reachable
     *       from a browser, not just from a broken client: an upload cut off mid-flight looks
     *       exactly like this to the server.</li>
     *   <li>{@code MissingServletRequestParameterException} — a required query parameter is
     *       absent ({@code /notes/markers} without {@code from}/{@code to}).</li>
     *   <li>{@code HttpMediaTypeNotSupportedException} — the body arrived under a content type
     *       the endpoint does not read. That one is a 415, not a 400; the status is the answer.</li>
     * </ul>
     *
     * <p>Logging them as WARN rather than ERROR is the point, not tidiness: a scanner spraying
     * malformed uploads must not be able to fill the log with false alarms, or a real 500 stops
     * being findable. Same reasoning as {@code NoResourceFoundException} below.
     */
    @ExceptionHandler({MissingServletRequestPartException.class, MissingServletRequestParameterException.class})
    public ResponseEntity<ErrorResponse> handleMissingInput(Exception ex) {
        log.warn("Incomplete request: {}", oneLine(ex.getMessage()));
        return ResponseEntity.badRequest()
            .body(new ErrorResponse("BAD_REQUEST", messageService.get("error.bad.request"), Instant.now()));
    }

    /**
     * An upload endpoint reached without a multipart body ("Current request is not a multipart
     * request"). Found 2026-10-19 by calling every operation in the API spec with junk: eighteen
     * admin upload routes answered 500 and logged ERROR with a stack trace. The size limit is a
     * subclass with its own, more specific handler above (413), and still wins.
     */
    @ExceptionHandler(MultipartException.class)
    public ResponseEntity<ErrorResponse> handleNotMultipart(MultipartException ex) {
        log.warn("Not a usable multipart request: {}", oneLine(ex.getMessage()));
        return ResponseEntity.badRequest()
            .body(new ErrorResponse("BAD_REQUEST", messageService.get("error.bad.request"), Instant.now()));
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ErrorResponse> handleUnsupportedMediaType(HttpMediaTypeNotSupportedException ex) {
        log.warn("Unsupported media type: {}", oneLine(ex.getMessage()));
        return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE)
            .body(new ErrorResponse("UNSUPPORTED_MEDIA_TYPE", messageService.get("error.bad.request"), Instant.now()));
    }

    /**
     * The caller accepts only a type we do not produce. Status alone: a JSON body is precisely what
     * they said they cannot read, and trying to write one fails the same way again.
     */
    @ExceptionHandler(HttpMediaTypeNotAcceptableException.class)
    public ResponseEntity<Void> handleNotAcceptable(HttpMediaTypeNotAcceptableException ex) {
        log.warn("Not acceptable: {}", oneLine(ex.getMessage()));
        return ResponseEntity.status(HttpStatus.NOT_ACCEPTABLE).build();
    }

    /** A constraint on a parameter itself (a list of ids, a path variable) rather than on a request record. */
    @ExceptionHandler(HandlerMethodValidationException.class)
    public ResponseEntity<ErrorResponse> handleParameterValidation(HandlerMethodValidationException ex) {
        log.warn("Parameter validation failed: {}", oneLine(ex.getMessage()));
        return ResponseEntity.badRequest()
            .body(new ErrorResponse("VALIDATION_ERROR", messageService.get("error.bad.request"), Instant.now()));
    }

    /**
     * A path that exists under a different verb. Answering 500 told a caller that the server
     * broke, when in fact it knows exactly what is wrong — and {@code Allow} names the fix.
     */
    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ErrorResponse> handleMethodNotSupported(HttpRequestMethodNotSupportedException ex) {
        log.warn("Method not supported: {}", oneLine(ex.getMessage()));
        ResponseEntity.BodyBuilder reply = ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED);
        Set<HttpMethod> allowed = ex.getSupportedHttpMethods();
        if (allowed != null && !allowed.isEmpty()) {
            reply.allow(allowed.toArray(new HttpMethod[0]));
        }
        return reply.body(new ErrorResponse("METHOD_NOT_ALLOWED", messageService.get("error.bad.request"), Instant.now()));
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<ErrorResponse> handleNoResourceFound(NoResourceFoundException ex) {
        log.debug("No resource for request: {}", oneLine(ex.getMessage()));
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
            .body(new ErrorResponse("NOT_FOUND", messageService.get("error.not.found"), Instant.now()));
    }

    @ExceptionHandler(Exception.class)
    public @Nullable ResponseEntity<ErrorResponse> handleGeneric(Exception ex) {
        // The visitor closed the tab or lost signal halfway through a photo. Nobody is left to
        // answer, and an ERROR with a stack trace for each of those buries the real ones.
        if (DisconnectedClientHelper.isClientDisconnectedException(ex)) {
            log.debug("Client went away: {}", oneLine(ex.getMessage()));
            return null;
        }
        log.error("Unexpected error", ex);
        return ResponseEntity.internalServerError()
            .body(new ErrorResponse("INTERNAL_ERROR", messageService.get("error.internal"), Instant.now()));
    }

    record ErrorResponse(String code, String message, Instant timestamp) {}

    /** These texts quote what the caller sent, and a line break in it would forge a log line. */
    static String oneLine(@Nullable String message) {
        return message == null ? "" : message.replaceAll("[\\p{Cntrl}\\u0085\\u2028\\u2029]", " ");
    }

    static String rootMessage(Throwable ex) {
        Throwable root = ex;
        while (root.getCause() != null && root.getCause() != root) {
            root = root.getCause();
        }
        String message = root.getMessage();
        return root.getClass().getSimpleName() + ": " + (message == null ? "" : message);
    }

    /** "Key (email)=(ola@x.pl)" → "Key (email)=(…)": which constraint, never whose data. */
    static String redactKeyValues(String message) {
        return message.replaceAll("\\(([^()]*)\\)=\\(([^()]*(?:\\([^()]*\\)[^()]*)*)\\)", "($1)=(…)");
    }
}
