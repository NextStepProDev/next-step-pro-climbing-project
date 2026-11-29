package pl.nextsteppro.climbing.architecture;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.cache.annotation.AnnotationCacheOperationSource;
import org.springframework.cache.interceptor.CacheEvictOperation;
import org.springframework.cache.interceptor.CacheOperation;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.type.filter.AnnotationTypeFilter;
import org.springframework.stereotype.Component;
import pl.nextsteppro.climbing.api.admin.course.AdminCourseService;
import pl.nextsteppro.climbing.api.reservation.ReservationService;
import pl.nextsteppro.climbing.api.user.UserService;

import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Asks Spring itself — the same parser the cache interceptor uses — which caches each method
 * evicts, instead of trusting that {@code @EvictCalendarCaches} and its neighbours read the way
 * they look. Two things are pinned:
 *
 * <ul>
 *   <li>the three calendar caches go together, everywhere: each view embeds the same summaries,
 *       and evicting one of them leaves the others serving the old state (the day view once fell
 *       out of a hand-copied list);</li>
 *   <li>the meta-annotation combines with a second {@code @CacheEvict} on the same method
 *       instead of one silently replacing the other.</li>
 * </ul>
 */
class CalendarCacheEvictionTest {

    private static final Set<String> CALENDAR = Set.of("calendarMonth", "calendarWeek", "calendarDay");

    private final AnnotationCacheOperationSource source = new AnnotationCacheOperationSource();

    @Test
    void shouldEvictAllThreeCalendarCachesWheneverItEvictsAnyOfThem() throws Exception {
        List<String> partial = new ArrayList<>();
        int evicting = 0;

        for (Class<?> type : components()) {
            for (Method method : type.getDeclaredMethods()) {
                if (!Modifier.isPublic(method.getModifiers())) continue;
                Set<String> evicted = evictedBy(method, type);
                Set<String> calendar = new TreeSet<>(evicted);
                calendar.retainAll(CALENDAR);
                if (calendar.isEmpty()) continue;
                evicting++;
                if (!evicted.containsAll(CALENDAR)) {
                    partial.add("%s.%s evicts only %s".formatted(type.getSimpleName(), method.getName(), calendar));
                }
            }
        }

        assertTrue(evicting > 30, "Found almost no calendar evictions (" + evicting + ") — the scan broke");
        assertTrue(partial.isEmpty(), """
            These evict some calendar caches but not all three; the views they skip keep serving \
            the old state. Use @EvictCalendarCaches:
            %s""".formatted(String.join("\n", partial)));
    }

    @Test
    void shouldEvictTheCalendarFromTheMetaAnnotationAlone() throws Exception {
        Method method = ReservationService.class.getMethod(
            "createReservation", UUID.class, UUID.class, String.class, int.class);

        assertEquals(CALENDAR, evictedBy(method, ReservationService.class));
    }

    @Test
    void shouldCombineTheMetaAnnotationWithASecondEviction() throws Exception {
        Method deleteAccount = UserService.class.getMethod("deleteAccount", UUID.class, String.class);
        Method deleteCourse = AdminCourseService.class.getMethod("deleteCourse", UUID.class);

        assertEquals(union(CALENDAR, Set.of("publicAscents")), evictedBy(deleteAccount, UserService.class));
        assertEquals(union(CALENDAR, Set.of("courseList", "courseDetail")),
            evictedBy(deleteCourse, AdminCourseService.class));
    }

    private Set<String> evictedBy(Method method, Class<?> type) {
        Collection<CacheOperation> operations = source.getCacheOperations(method, type);
        Set<String> names = new TreeSet<>();
        if (operations == null) return names;
        for (CacheOperation op : operations) {
            if (op instanceof CacheEvictOperation) names.addAll(op.getCacheNames());
        }
        return names;
    }

    private static Set<String> union(Set<String> a, Set<String> b) {
        Set<String> out = new TreeSet<>(a);
        out.addAll(b);
        return out;
    }

    private static List<Class<?>> components() throws ClassNotFoundException {
        var scanner = new ClassPathScanningCandidateComponentProvider(false);
        scanner.addIncludeFilter(new AnnotationTypeFilter(Component.class));
        List<Class<?>> types = new ArrayList<>();
        for (BeanDefinition candidate : scanner.findCandidateComponents("pl.nextsteppro.climbing")) {
            types.add(Class.forName(candidate.getBeanClassName()));
        }
        return types;
    }
}
