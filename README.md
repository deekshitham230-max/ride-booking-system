# RideFlow - Ride Booking System

A mobile-first ride booking website made with HTML, CSS and JavaScript. No installation, server or database is needed.

## Run it

Extract the ZIP and double-click `index.html` to open it in Google Chrome.

## Features

- Passenger registration, login and profile
- Bike, Auto and Car booking with a fare estimate before confirmation
- Automatic driver allocation with a unique booking ID
- Ride history, booking status and cancellation
- Admin dashboard: statistics, driver management and booking status
- Data stored in the browser with LocalStorage

## Fares

| Vehicle | Base fare | Per km |
|---------|-----------|--------|
| Bike    | ₹20       | ₹8     |
| Auto    | ₹30       | ₹12    |
| Car     | ₹50       | ₹18    |

Fare = base fare + (distance x per km rate)

## Driver allocation

1. Take the drivers whose vehicle type matches the request.
2. Keep those who are available and have no active ride.
3. Assign the first one in the list and mark them unavailable.
4. Completing or cancelling the ride makes them available again.
5. If nobody is free, show a message and create no booking.

This is first-available allocation. It does not use GPS or find the nearest driver. The distance is typed in by the passenger.

## Booking status

Driver assigned -> On trip -> Completed. A ride can be cancelled from either active status by the admin, and by the passenger before the trip starts.

## Demo script (about 3 minutes)

1. Register a passenger.
2. Book a Bike ride of 5 km (fare ₹60). Note the driver and booking ID.
3. Book a second Bike ride. A different driver is assigned.
4. Book a third Bike ride. The "no driver available" message appears.
5. Open Admin (password `admin123`) and complete one ride. The driver becomes available.
6. Refresh the page. The data is still there.

Use **Admin > Overview > Reset demo data** before your review to start clean.

## Publish with GitHub Pages

1. Create a public repository named `ride-booking-system`.
2. Choose **uploading an existing file** and drag in the *contents* of the extracted folder, so `index.html` is at the top level. Commit.
3. Open **Settings > Pages**. Under "Build and deployment" choose **Deploy from a branch**, then `main` and `/ (root)`. Save.
4. After a few minutes the site is at `https://deekshitham230-max.github.io/ride-booking-system/`

`.gitignore` starts with a dot, so some computers hide it. The site works without it.

## Limitations

This is a college demonstration. The admin password and all data are held in the browser, so it is not secure for real use. Each browser and device keeps its own separate data. Do not enter real passwords.

## Project structure

```
ride-booking-system/
├── index.html
├── css/style.css
├── js/app.js
├── assets/logo.svg
├── README.md
└── .gitignore
```
