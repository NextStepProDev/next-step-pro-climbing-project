package pl.nextsteppro.climbing.integration;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import pl.nextsteppro.climbing.domain.user.User;
import pl.nextsteppro.climbing.domain.user.UserRepository;
import pl.nextsteppro.climbing.domain.user.UserRole;
import pl.nextsteppro.climbing.infrastructure.security.JwtService;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

/**
 * Well-formed input with an absurd value: the parser accepts it, so {@code ApiSweepIntegrationTest}
 * never sends it. Every write here must be refused, nothing may be stored (no transaction to undo it).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "app.rate-limit.enabled=false")
@ActiveProfiles("test")
class ExtremeInputIntegrationTest {

    @MockitoBean JavaMailSender javaMailSender;
    @LocalServerPort int port;
    @Autowired UserRepository userRepository;
    @Autowired JwtService jwtService;

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private User admin;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        BaseIntegrationTest.configureProperties(registry);
    }

    @BeforeEach
    void admin() {
        User user = new User("extreme-admin@test.local", "Extreme", "Test", "+48123123123", "extreme-admin");
        user.setRole(UserRole.ADMIN);
        user.setEmailVerified(true);
        admin = userRepository.save(user);
    }

    @AfterEach
    void cleanUp() {
        userRepository.delete(admin);
    }

    @ParameterizedTest
    @CsvSource({
        "/api/calendar/day/%2B999999999-12-31",
        "/api/calendar/week/%2B999999999-12-31",
        "/api/calendar/week/-999999999-01-01",
        "/api/calendar/day/0002-01-01",
        "/api/calendar/month/9999-12",
        "/api/admin/slots/upcoming?from=%2B999999999-12-31",
    })
    void shouldRefuseADateNobodyMeans(String path) throws Exception {
        assertEquals(400, send("GET", path, null, "application/json").statusCode());
    }

    @ParameterizedTest
    @CsvSource({
        "/api/admin/activity-logs", "/api/admin/news", "/api/admin/training-requests", "/api/admin/contact/conversations",
    })
    void shouldAnswerAnImpossiblePageNumber(String path) throws Exception {
        assertEquals(200, send("GET", path + "?page=-1&size=0", null, "application/json").statusCode(), path);
        assertEquals(200, send("GET", path + "?page=2147483647&size=100", null, "application/json").statusCode(), path);
    }

    @Test
    void shouldRefuseADateInABodyToo() throws Exception {
        var response = send("POST", "/api/admin/slots",
            "{\"date\":\"+999999999-12-31\",\"startTime\":\"10:00\",\"endTime\":\"11:00\",\"maxParticipants\":1}",
            "application/json");
        assertEquals(400, response.statusCode());
    }

    @Test
    void shouldNotNameJavaTypesWhenTheEventTypeIsUnknown() throws Exception {
        var response = send("POST", "/api/admin/events",
            "{\"title\":\"X\",\"eventType\":\"NOPE\",\"startDate\":\"2027-01-01\",\"endDate\":\"2027-01-01\",\"maxParticipants\":1}",
            "application/json");
        assertEquals(400, response.statusCode());
        assertFalse(response.body().contains("nextsteppro"), response.body());
    }

    @Test
    void shouldAnswer406WhenTheCallerAcceptsNothingWeSend() throws Exception {
        assertEquals(406, send("GET", "/api/courses", null, "application/pdf").statusCode());
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "/api/admin/events | {'title':'@256','eventType':'COURSE','startDate':'2027-01-01','endDate':'2027-01-01','maxParticipants':1}",
        "/api/admin/slots | {'title':'@201','date':'2027-01-01','startTime':'10:00','endTime':'11:00','maxParticipants':1,'isAvailabilityWindow':false,'isUnavailable':false}",
        "/api/admin/news | {'title':'X','language':'polski'}",
        "/api/admin/instructors | {'firstName':'X','lastName':'Y','language':'polski'}",
        "/api/admin/videos | {'title':'X','youtubeUrl':'https://youtu.be/x','content':'@100001'}",
        "/api/admin/gallery/albums | {'name':'X','description':'@5001'}",
        "/api/admin/mail/send | {'recipientType':'SELECTED','userIds':[],'subject':'@256','body':'x'}",
    })
    void shouldRefuseAnOverlongFieldWithASentence(String path, String body) throws Exception {
        String json = java.util.regex.Pattern.compile("@(\\d+)").matcher(body.replace('\'', '"'))
            .replaceAll(m -> "a".repeat(Integer.parseInt(m.group(1))));
        var response = send("POST", path, json, "application/json");
        assertEquals(400, response.statusCode(), path + " " + response.body());
        assertEquals(true, response.body().contains("VALIDATION_ERROR"), response.body());
    }

    private HttpResponse<String> send(String method, String path, String body, String accept) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
            .timeout(Duration.ofSeconds(20))
            .header("Accept", accept)
            .header("Authorization", "Bearer " + jwtService.generateAccessToken(admin))
            .method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
        if (body != null) request.header("Content-Type", "application/json");
        return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }
}
