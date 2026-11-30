package com.flight.booking.model

import jakarta.persistence.*

/**
 * One row per seat that is currently held by a CONFIRMED booking.
 * The unique constraint on (flight_number, seat_number) is enforced by the database itself,
 * so two concurrent requests for the same seat can never both commit: the second insert fails.
 */
@Entity
@Table(
    name = "seat_holds",
    uniqueConstraints = [UniqueConstraint(name = "uq_seat_hold_flight_seat", columnNames = ["flight_number", "seat_number"])]
)
data class SeatHold(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long? = null,
    @Column(name = "flight_number", nullable = false)
    val flightNumber: String = "",
    @Column(name = "seat_number", nullable = false)
    val seatNumber: String = "",
    @Column(name = "booking_id")
    var bookingId: Long? = null
)
