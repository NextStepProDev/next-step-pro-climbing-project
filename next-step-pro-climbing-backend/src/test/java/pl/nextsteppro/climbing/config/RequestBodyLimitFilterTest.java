package pl.nextsteppro.climbing.config;

import org.junit.jupiter.api.Test;
import org.springframework.context.support.StaticMessageSource;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.Locale;

import static org.junit.jupiter.api.Assertions.*;

class RequestBodyLimitFilterTest {

    private static final int LIMIT = (int) RequestBodyLimitFilter.MAX_BYTES;

    private static MockHttpServletRequest request(String contentType, int length) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/login");
        request.setContentType(contentType);
        request.setContent(new byte[length]);
        return request;
    }

    private static MockHttpServletResponse send(MockHttpServletRequest request) throws Exception {
        StaticMessageSource messages = new StaticMessageSource();
        messages.addMessage("error.request.too.large", Locale.of("pl"), "Za dużo");
        MockHttpServletResponse response = new MockHttpServletResponse();
        new RequestBodyLimitFilter(messages).doFilter(request, response, new MockFilterChain());
        return response;
    }

    @Test
    void shouldRefuseMoreThanAMegabyteThatIsNotAnUpload() throws Exception {
        MockHttpServletResponse response = send(request("application/json", LIMIT + 1));

        assertEquals(413, response.getStatus());
        assertTrue(response.getContentAsString().contains("Za dużo"));
        assertEquals(413, send(request(null, LIMIT + 1)).getStatus());
    }

    @Test
    void shouldLetAnOrdinaryRequestThrough() throws Exception {
        assertEquals(200, send(request("application/json", LIMIT)).getStatus());
        assertEquals(200, send(new MockHttpServletRequest("GET", "/api/news")).getStatus());
    }

    @Test
    void shouldLeaveUploadsToTheirOwnLimits() throws Exception {
        assertEquals(200, send(request("Multipart/form-data; boundary=x", LIMIT * 5)).getStatus());
    }

    @Test
    void shouldRefuseABodyThatDoesNotSayHowLongItIs() throws Exception {
        MockHttpServletRequest chunked = new MockHttpServletRequest("POST", "/api/auth/login");
        chunked.addHeader("Transfer-Encoding", "chunked");

        assertEquals(413, send(chunked).getStatus());
    }
}
