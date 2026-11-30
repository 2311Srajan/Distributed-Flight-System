package com.flight.booking.service

import com.flight.booking.model.Booking
import com.flight.booking.model.SeatHold
import com.flight.booking.repository.BookingRepository
import com.flight.booking.repository.SeatHoldRepository
import org.springframework.dao.ConcurrencyFailureException
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

class SeatAlreadyBookedException(flight: String, seat: String) :
    RuntimeException("Seat $seat on flight $flight is already booked")

class BookingNotFoundException(id: Long) : RuntimeException("Booking $id not found")

class InvalidBookingException(message: String) : RuntimeException(message)

private val SEAT = Regex("^[1-9][0-9]?[A-F]$")
private val FLIGHT = Regex("^[A-Z0-9]{2}[0-9]{1,4}$")

@Service
class BookingService(
    private val repository: BookingRepository,
    private val seatHolds: SeatHoldRepository
) {

    /**
     * Books a seat. The seat hold insert runs first and is flushed immediately, so the
     * database unique constraint decides the winner when many requests race for one seat.
     * Losers get SeatAlreadyBookedException (HTTP 409) and their transaction rolls back.
     */
    @Transactional
    fun createBooking(request: Booking): Booking {
        val flight = request.flightNumber.trim().uppercase()
        val seat = request.seatNumber.trim().uppercase()
        val name = request.passengerName.trim()
        if (!FLIGHT.matches(flight)) throw InvalidBookingException("flightNumber must look like AI101")
        if (!SEAT.matches(seat)) throw InvalidBookingException("seatNumber must look like 12A (rows 1-99, seats A-F)")
        if (name.isEmpty() || name.length > 80) throw InvalidBookingException("passengerName is required (max 80 characters)")

        val hold = try {
            seatHolds.saveAndFlush(SeatHold(flightNumber = flight, seatNumber = seat))
        } catch (e: DataIntegrityViolationException) {
            throw SeatAlreadyBookedException(flight, seat)
        } catch (e: ConcurrencyFailureException) {
            // Some databases report a lost race on the same key as a lock failure rather than a duplicate key.
            throw SeatAlreadyBookedException(flight, seat)
        }
        val saved = repository.save(Booking(passengerName = name, flightNumber = flight, seatNumber = seat, status = "CONFIRMED"))
        hold.bookingId = saved.id
        seatHolds.save(hold)
        return saved
    }

    @Transactional(readOnly = true)
    fun getBookingById(id: Long): Booking =
        repository.findById(id).orElseThrow { BookingNotFoundException(id) }

    @Transactional(readOnly = true)
    fun confirmedBookings(flightNumber: String): List<Booking> =
        repository.findByFlightNumberAndStatus(flightNumber.trim().uppercase(), "CONFIRMED")

    /** Cancels a booking and releases its seat so it can be booked again. */
    @Transactional
    fun cancelBooking(id: Long) {
        val booking = getBookingById(id)
        if (booking.status == "CANCELLED") return
        booking.status = "CANCELLED"
        repository.save(booking)
        seatHolds.deleteByBookingId(id)
    }
}
