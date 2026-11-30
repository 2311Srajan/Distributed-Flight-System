package com.flight.booking.repository

import com.flight.booking.model.SeatHold
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.stereotype.Repository

@Repository
interface SeatHoldRepository : JpaRepository<SeatHold, Long> {
    fun deleteByBookingId(bookingId: Long): Long
}
