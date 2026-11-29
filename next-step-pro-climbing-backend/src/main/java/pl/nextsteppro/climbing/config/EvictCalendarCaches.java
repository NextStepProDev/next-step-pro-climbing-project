package pl.nextsteppro.climbing.config;

import org.springframework.cache.annotation.CacheEvict;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Clears all three calendar caches (month, week, day) after the method runs.
 *
 * <p>Every write that changes what a calendar shows — a slot, an event, a reservation, a seat —
 * has to clear all three, because each view embeds the same summaries. This used to be the same
 * three-line {@code @Caching} block copied onto 41 methods, and the day view once fell out of one
 * copy (a course rename kept its old title there). One name, one list.
 *
 * <p>Combine freely with another {@code @CacheEvict} on the same method (course caches, the
 * public ascent feed): Spring collects every merged {@code @CacheEvict}, direct and meta.
 *
 * <p>⚠️ Like any cache annotation it does nothing on a non-public method or a self-call —
 * {@code SpringProxyAnnotationsTest} recognises it as one of the proxied annotations.
 */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
@Documented
@CacheEvict(cacheNames = {"calendarMonth", "calendarWeek", "calendarDay"}, allEntries = true)
public @interface EvictCalendarCaches {
}
