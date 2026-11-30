package com.flight.booking

import com.flight.booking.model.Booking
import com.flight.booking.repository.BookingRepository
import com.flight.booking.repository.SeatHoldRepository
import com.flight.booking.service.BookingService
import com.flight.booking.service.InvalidBookingException
import com.flight.booking.service.SeatAlreadyBookedException
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

@SpringBootTest
class BookingServiceTest {

    @Autowired lateinit var service: BookingService
    @Autowired lateinit var bookings: BookingRepository
    @Autowired lateinit var holds: SeatHoldRepository

    @BeforeEach
    fun clean() {
        holds.deleteAll()
        bookings.deleteAll()
    }

    private fun req(seat: String = "12A", name: String = "Srajan", flight: String = "AI101") =
        Booking(passengerName = name, flightNumber = flight, seatNumber = seat)

    @Test
    fun `books a free seat`() {
        val b = service.createBooking(req())
        assertEquals("CONFIRMED", b.status)
        assertEquals(1, service.confirmedBookings("AI101").size)
    }

    @Test
    fun `second booking of the same seat is rejected`() {
        service.createBooking(req(name = "First"))
        assertThrows<SeatAlreadyBookedException> { service.createBooking(req(name = "Second")) }
        assertEquals(1, service.confirmedBookings("AI101").size)
    }

    @Test
    fun `same seat on a different flight is allowed`() {
        service.createBooking(req(flight = "AI101"))
        service.createBooking(req(flight = "6E202"))
        assertEquals(2, bookings.count())
    }

    @Test
    fun `cancelling releases the seat`() {
        val b = service.createBooking(req(name = "First"))
        service.cancelBooking(b.id!!)
        val again = service.createBooking(req(name = "Second"))
        assertEquals("Second", again.passengerName)
        assertEquals(1, service.confirmedBookings("AI101").size)
    }

    @Test
    fun `invalid seat and flight are rejected`() {
        assertThrows<InvalidBookingException> { service.createBooking(req(seat = "12Z")) }
        assertThrows<InvalidBookingException> { service.createBooking(req(flight = "hello world")) }
        assertThrows<InvalidBookingException> { service.createBooking(req(name = " ")) }
    }

    @Test
    fun `50 concurrent requests for one seat produce exactly one booking`() {
        val threads = 50
        val pool = Executors.newFixedThreadPool(threads)
        val start = CountDownLatch(1)
        val tasks = (1..threads).map { i ->
            Callable {
                start.await()
                try { service.createBooking(req(name = "User$i")); true } catch (e: Exception) { false }
            }
        }
        val futures = tasks.map { pool.submit(it) }
        start.countDown()
        val wins = futures.count { it.get() }
        pool.shutdown()

        assertEquals(1, wins)
        assertEquals(1, service.confirmedBookings("AI101").size)
        assertEquals(1L, holds.count())
    }
}
