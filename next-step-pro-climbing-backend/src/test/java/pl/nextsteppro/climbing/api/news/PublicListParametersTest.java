package pl.nextsteppro.climbing.api.news;

import org.junit.jupiter.api.Test;
import pl.nextsteppro.climbing.api.course.CourseController;
import pl.nextsteppro.climbing.api.course.CourseService;
import pl.nextsteppro.climbing.api.instructor.InstructorController;
import pl.nextsteppro.climbing.api.instructor.InstructorService;

import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

/**
 * The language and page of a public list are its cache key. Anything a visitor invents would fill the
 * cache with empty answers and push the real ones out.
 */
class PublicListParametersTest {

    private final NewsService news = mock(NewsService.class);
    private final CourseService courses = mock(CourseService.class);
    private final InstructorService instructors = mock(InstructorService.class);

    @Test
    void shouldReadAnUnknownLanguageAsPolish() {
        new NewsController(news).getAll(0, 12, "x1", null, false, null);
        new CourseController(courses).getAll("x2");
        new InstructorController(instructors).getAllInstructors("pl-PL");

        verify(news).getAllPublished(anyInt(), anyInt(), eq("pl"), isNull(), eq(false), isNull());
        verify(courses).getAllPublished("pl");
        verify(instructors).getAllActiveInstructors("pl");
    }

    @Test
    void shouldKeepALanguageTheSiteSpeaks() {
        new CourseController(courses).getAll("es");

        verify(courses).getAllPublished("es");
    }

    @Test
    void shouldNotLookPastTheThousandthPage() {
        new NewsController(news).getAll(Integer.MAX_VALUE, 12, "en", null, false, null);

        verify(news).getAllPublished(eq(1000), eq(12), eq("en"), isNull(), eq(false), isNull());
    }
}
