package com.flight.booking.controller

import com.flight.booking.model.Booking
import com.flight.booking.service.BookingNotFoundException
import com.flight.booking.service.BookingService
import com.flight.booking.service.InvalidBookingException
import com.flight.booking.service.SeatAlreadyBookedException
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.*

@RestController
@RequestMapping("/api/bookings")
class BookingController(private val service: BookingService) {

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun createBooking(@RequestBody booking: Booking): Booking = service.createBooking(booking)

    @GetMapping("/{id}")
    fun getBooking(@PathVariable id: Long): Booking = service.getBookingById(id)

    /** Confirmed bookings for one flight, used by the web app to grey out taken seats. */
    @GetMapping
    fun listForFlight(@RequestParam flightNumber: String): List<Booking> = service.confirmedBookings(flightNumber)

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun cancelBooking(@PathVariable id: Long) = service.cancelBooking(id)

    @ExceptionHandler(SeatAlreadyBookedException::class)
    fun seatTaken(e: SeatAlreadyBookedException) = ResponseEntity.status(HttpStatus.CONFLICT).body(mapOf("error" to e.message))

    @ExceptionHandler(BookingNotFoundException::class)
    fun notFound(e: BookingNotFoundException) = ResponseEntity.status(HttpStatus.NOT_FOUND).body(mapOf("error" to e.message))

    @ExceptionHandler(InvalidBookingException::class)
    fun invalid(e: InvalidBookingException) = ResponseEntity.badRequest().body(mapOf("error" to e.message))
}
