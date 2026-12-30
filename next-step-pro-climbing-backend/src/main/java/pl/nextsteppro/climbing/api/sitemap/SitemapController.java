package pl.nextsteppro.climbing.api.sitemap;

import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import pl.nextsteppro.climbing.domain.course.CourseRepository;
import pl.nextsteppro.climbing.domain.gallery.AlbumRepository;
import pl.nextsteppro.climbing.domain.instructor.InstructorRepository;
import pl.nextsteppro.climbing.domain.instructor.InstructorType;
import pl.nextsteppro.climbing.domain.news.NewsRepository;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

/**
 * Every language version of a page is its own URL ({@code ?language=xx}) and lists its siblings as
 * hreflang alternates, so Google can index the English and Spanish pages instead of folding them
 * into the Polish one. The frontend's {@code PageHead} emits the same alternates and a
 * self-referencing canonical; the two must agree, or Google ignores the annotations.
 *
 * <p>Pages whose content is the same in every language (home, FAQ, lists) get one URL per language
 * plus the bare URL as {@code x-default}: without a parameter the app picks the visitor's language.
 * CMS records (news, courses, team) are a separate row per language, so their alternates are the
 * other rows of the same translation group.
 *
 * <p>No {@code lastmod}: it used to say "today" on every page, which Google learns to distrust, and
 * a row's own {@code updatedAt} misses edits made to its content blocks.
 */
@RestController
public class SitemapController {

    static final List<String> LANGUAGES = List.of("pl", "en", "es");
    private static final String X_DEFAULT_LANGUAGE = "en";

    private final NewsRepository newsRepository;
    private final CourseRepository courseRepository;
    private final AlbumRepository albumRepository;
    private final InstructorRepository instructorRepository;
    private final String baseUrl;

    public SitemapController(
            NewsRepository newsRepository,
            CourseRepository courseRepository,
            AlbumRepository albumRepository,
            InstructorRepository instructorRepository,
            @Value("${app.base-url}") String baseUrl) {
        this.newsRepository = newsRepository;
        this.courseRepository = courseRepository;
        this.albumRepository = albumRepository;
        this.instructorRepository = instructorRepository;
        this.baseUrl = baseUrl;
    }

    // Open to anyone and outside the rate limit, so repeated requests must not reach the database.
    // Nothing evicts it: crawlers are already told to keep their copy for hours.
    @Cacheable("sitemap")
    @GetMapping(value = "/api/sitemap.xml", produces = MediaType.APPLICATION_XML_VALUE)
    public ResponseEntity<byte[]> sitemap() {
        var sb = new StringBuilder();
        sb.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
        sb.append("<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\"");
        sb.append(" xmlns:xhtml=\"http://www.w3.org/1999/xhtml\">\n");

        addLanguageNeutral(sb, "/", "1.0", "weekly");
        addLanguageNeutral(sb, "/calendar", "0.9", "daily");
        addLanguageNeutral(sb, "/kursy", "0.8", "weekly");
        addLanguageNeutral(sb, "/aktualnosci", "0.8", "daily");
        addLanguageNeutral(sb, "/team/instruktorzy", "0.7", "monthly");
        addLanguageNeutral(sb, "/team/zawodnicy", "0.7", "monthly");
        addLanguageNeutral(sb, "/galeria", "0.6", "weekly");
        addLanguageNeutral(sb, "/filmy", "0.6", "weekly");
        addLanguageNeutral(sb, "/kontakt", "0.5", "monthly");
        addLanguageNeutral(sb, "/faq", "0.4", "monthly");

        addTranslated(sb, newsRepository.findAll().stream()
                .filter(n -> n.isPublished())
                .map(n -> new Translated("/aktualnosci/" + n.getId(), n.getLanguage(), n.getTranslationGroupId()))
                .toList(), "0.7");

        addTranslated(sb, courseRepository.findAll().stream()
                .filter(c -> c.isPublished())
                .map(c -> new Translated("/kursy/" + c.getId(), c.getLanguage(), c.getTranslationGroupId()))
                .toList(), "0.8");

        // Albums have one name for every language, so they stay a single URL.
        albumRepository.findAllPublishedAlbumSummaries()
                .forEach(a -> addUrl(sb, "/galeria/" + a.getId(), "0.5", "monthly", Map.of()));

        var instructors = instructorRepository.findByActiveTrueOrderByDisplayOrderAscCreatedAtAsc();
        addTranslated(sb, instructors.stream()
                .filter(i -> i.getMemberType() == InstructorType.INSTRUCTOR)
                .map(i -> new Translated("/team/instruktorzy/" + i.getId(), i.getLanguage(), i.getTranslationGroupId()))
                .toList(), "0.6");
        addTranslated(sb, instructors.stream()
                .filter(i -> i.getMemberType() == InstructorType.COMPETITOR)
                .map(i -> new Translated("/team/zawodnicy/" + i.getId(), i.getLanguage(), i.getTranslationGroupId()))
                .toList(), "0.6");

        sb.append("</urlset>");

        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(6, TimeUnit.HOURS).cachePublic())
                .body(sb.toString().getBytes(StandardCharsets.UTF_8));
    }

    /** One CMS row: its path, its language and the group its translations share. */
    private record Translated(String path, @Nullable String language, @Nullable UUID groupId) {

        boolean hasKnownLanguage() {
            return language != null && LANGUAGES.contains(language);
        }

        /** The URL Google should index: pinned to the row's language, so the interface matches the content. */
        String loc() {
            return hasKnownLanguage() ? withLanguage(path, language) : path;
        }
    }

    private void addLanguageNeutral(StringBuilder sb, String path, String priority, String changefreq) {
        Map<String, String> alternates = new LinkedHashMap<>();
        for (String lang : LANGUAGES) {
            alternates.put(lang, withLanguage(path, lang));
        }
        alternates.put("x-default", path);

        addUrl(sb, path, priority, changefreq, alternates);
        for (String lang : LANGUAGES) {
            addUrl(sb, withLanguage(path, lang), priority, changefreq, alternates);
        }
    }

    private void addTranslated(StringBuilder sb, List<Translated> rows, String priority) {
        Map<Object, List<Translated>> groups = new LinkedHashMap<>();
        for (Translated row : rows) {
            // A row without a group (never in production: the column is NOT NULL) stands alone.
            Object key = row.groupId() != null ? row.groupId() : row.path();
            groups.computeIfAbsent(key, k -> new ArrayList<>()).add(row);
        }

        for (List<Translated> group : groups.values()) {
            Map<String, String> alternates = new LinkedHashMap<>();
            for (Translated sibling : group) {
                // One URL per language: a second row in the same language would make the
                // annotation ambiguous, so the first one wins.
                if (sibling.hasKnownLanguage()) {
                    alternates.putIfAbsent(sibling.language(), sibling.loc());
                }
            }
            if (alternates.size() < 2) {
                // A page with no translation has nothing to point at.
                alternates.clear();
            } else if (alternates.containsKey(X_DEFAULT_LANGUAGE)) {
                alternates.put("x-default", alternates.get(X_DEFAULT_LANGUAGE));
            }
            for (Translated row : group) {
                addUrl(sb, row.loc(), priority, "monthly", alternates);
            }
        }
    }

    static String withLanguage(String path, String language) {
        return path + "?language=" + language;
    }

    private void addUrl(StringBuilder sb, String path, String priority, String changefreq,
                        Map<String, String> alternates) {
        sb.append("  <url>\n");
        sb.append("    <loc>").append(xml(baseUrl + path)).append("</loc>\n");
        for (var alternate : alternates.entrySet()) {
            sb.append("    <xhtml:link rel=\"alternate\" hreflang=\"").append(alternate.getKey())
                    .append("\" href=\"").append(xml(baseUrl + alternate.getValue())).append("\"/>\n");
        }
        sb.append("    <changefreq>").append(changefreq).append("</changefreq>\n");
        sb.append("    <priority>").append(priority).append("</priority>\n");
        sb.append("  </url>\n");
    }

    private static String xml(String value) {
        return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }
}
