package pl.nextsteppro.climbing.config;

import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.env.PropertySource;

import java.io.IOException;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Production stores uploads on the volume mounted at /app/uploads, and nothing in the container
 * sets STORAGE_ROOT. The base default is the relative ./uploads, which reached the volume only
 * because the image's WORKDIR is /app. The prod profile says the path itself; this pins it.
 */
class ProdStorageRootTest {

    @Test
    void shouldPointProductionAtTheMountedVolumeWithoutRelyingOnTheWorkingDirectory() throws IOException {
        List<PropertySource<?>> sources = new YamlPropertySourceLoader()
            .load("prod", new ClassPathResource("application-prod.yml"));

        assertEquals("${STORAGE_ROOT:/app/uploads}", sources.getFirst().getProperty("app.storage.root"));
    }
}
