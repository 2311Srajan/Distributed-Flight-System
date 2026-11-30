package com.flight.booking.config

import org.springframework.context.annotation.Configuration
import org.springframework.web.servlet.config.annotation.CorsRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer

/** Lets the SkyLine web app (GitHub Pages or a local dev server) call this API from the browser. */
@Configuration
class CorsConfig : WebMvcConfigurer {
    override fun addCorsMappings(registry: CorsRegistry) {
        registry.addMapping("/api/**")
            .allowedOrigins("https://2311srajan.github.io", "http://localhost:5500", "http://127.0.0.1:5500", "http://localhost:8000")
            .allowedMethods("GET", "POST", "DELETE", "OPTIONS")
    }
}
