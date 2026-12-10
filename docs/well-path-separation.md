# Well path separation from directional surveys

The Statistics panel can calculate the shortest distance between directional
survey paths. The section appears only when the current table has survey
columns, so ordinary production and sales tables are unchanged.

## Input

One row is one survey station. The app groups rows by well and sorts them by
measured depth (MD).

| Column | Required | Meaning |
| --- | --- | --- |
| Well | Yes | Well name. |
| MD | Yes | Measured depth in feet. |
| TVD, Northing, Easting | One option | Position in feet. TVD is positive down; northing is north; easting is east. |
| Inclination, Azimuth | Other option | Degrees from vertical and clockwise from north. Used when TVD, northing and easting are absent. |
| Facility, Formation | No | Labels in the chart and legend. |

The app uses supplied TVD/northing/easting directly. If any station lacks them,
it computes positions for that well from MD, inclination and azimuth with the
minimum-curvature method. A well needs at least two stations. The first station
is the local reference at northing 0, easting 0 and TVD 0.

## Method

- Each pair of adjacent stations is a straight segment in 3D.
- The app finds the closest points between every segment of one well and every
  segment of the other well. That is the minimum separation for the sampled
  path.
- Separation is in feet and metres. 1 ft = 0.3048 m.
- The section reports the closest pair, the MD and TVD at both closest points,
  the number of pairs within 1,000 ft and the number within 500 ft, and a table
  of the closest pairs.
- A plan view shows northing against easting, with the closest approach as a
  dashed line.

The **Well Survey Pad** sample has four wells, 14 stations and a 600 ft closest
pair between two parallel horizontal wells. Two vertical wells are 1,000 ft
apart. The sample supplies TVD and plan coordinates.

## Limits

- The path between stations is a straight line. A real survey has curvature
  between stations; use enough stations for the decision.
- Survey measurement error, magnetic declination, gyro drift and positional
  uncertainty are not modelled. The result is geometric, not a probability of
  collision.
- The app does not apply a regulatory separation rule, a safety factor or an
  anti-collision standard. Use the numbers as input to your own rule.
- Units are feet. A table in metres is not converted; convert before import or
  treat metres as feet consistently for relative comparisons.
- The first station sets the local origin, so absolute coordinates are not
  needed. A common coordinate system is required when supplied positions are
  used.
- Path separation is separate from **Well spacing (3D)**, which compares one
  wellhead/total-depth point per well from latitude, longitude and depth.

## Verification

1. Open **Data source → Well Survey Pad**.
2. Open **Stats**. The **Well path separation** section shows 4 wells, 14
   stations and 600 ft (182.9 m) between Horizontal C and Horizontal D.
3. The closest-pair table lists 600 ft for C/D, 1,000 ft for C/Vertical B,
   1,000 ft for Vertical A/Vertical B and 1,166 ft for Horizontal D/Vertical B.
4. Check that the chart shows four paths, a dashed closest-approach line and a
   legend with the facility for each well.
5. Change the scope to **Marked** and confirm the section requires at least two
   wells in that scope.

`test/wellPath.test.ts` has 10 tests: column guessing, vertical minimum
curvature, a 90-degree build, supplied positions, missing inputs, segment
distance, two vertical wells, two parallel horizontal wells, one well, and the
bundled sample.
