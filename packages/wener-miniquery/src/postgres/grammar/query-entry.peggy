// Query profile. This binding propagates through CTEs inside every nested query.
Main = _ @Query _ ";"? _ EOF
CteBody = Query
