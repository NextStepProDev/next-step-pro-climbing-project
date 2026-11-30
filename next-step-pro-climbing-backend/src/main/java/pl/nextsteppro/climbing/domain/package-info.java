/**
 * Every TIME value — entity columns and query parameters alike — is bound as a plain wall-clock
 * hour, never through {@code hibernate.jdbc.time_zone}.
 * <p>
 * That setting (UTC) is right for instants and wrong for an hour of the day: Hibernate turns a
 * {@code LocalTime} into {@code java.sql.Time} in the JVM's zone and binds it through a UTC calendar,
 * so on a JVM that is not on UTC 18:00 is stored as 17:00. Production is on UTC, which hid it; a twin
 * app hit it in production the day its container got a Warsaw zone. Registering the type code once,
 * here, rather than annotating each field, matters: per-field {@code @JdbcType} fixes the column but
 * leaves a parameter such as {@code ts.endTime <= :now} on the old binding, an hour apart from the
 * column it is compared with. {@code HourStorageIntegrationTest} pins both.
 */
@NullMarked
@JdbcTypeRegistration(value = LocalTimeJdbcType.class, registrationCode = Types.TIME)
package pl.nextsteppro.climbing.domain;

import org.hibernate.annotations.JdbcTypeRegistration;
import org.hibernate.type.descriptor.jdbc.LocalTimeJdbcType;
import org.jspecify.annotations.NullMarked;

import java.sql.Types;
