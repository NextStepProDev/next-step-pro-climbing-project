package pl.nextsteppro.climbing.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.MessageSource;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Locale;

/**
 * At most 1 MB for a request that is not a file upload. nginx has to let 15 MB through for photos, and
 * it cannot tell them apart; without this a login form could carry 15 MB of JSON, all of it parsed into
 * memory before any field is measured. The longest article is a few dozen kilobytes.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 2)
public class RequestBodyLimitFilter extends OncePerRequestFilter {

    static final long MAX_BYTES = 1024 * 1024;

    private final MessageSource messageSource;

    public RequestBodyLimitFilter(MessageSource messageSource) {
        this.messageSource = messageSource;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (!isUpload(request) && isTooLong(request)) {
            String message = messageSource.getMessage("error.request.too.large", null, RateLimitFilter.resolveLocale(request));
            RateLimitFilter.writeRefusal(response, HttpStatus.CONTENT_TOO_LARGE, "PAYLOAD_TOO_LARGE", message);
            return;
        }
        chain.doFilter(request, response);
    }

    /**
     * A body of unannounced length is refused too, as its size shows only once it has been read. No
     * browser sends one, and nginx reads the whole body first and passes on its length.
     */
    private static boolean isTooLong(HttpServletRequest request) {
        return request.getContentLengthLong() > MAX_BYTES || request.getHeader(HttpHeaders.TRANSFER_ENCODING) != null;
    }

    /** Uploads have their own limits: {@code spring.servlet.multipart} and the storage layer. */
    private static boolean isUpload(HttpServletRequest request) {
        String type = request.getContentType();
        return type != null && type.toLowerCase(Locale.ROOT).startsWith("multipart/");
    }
}
