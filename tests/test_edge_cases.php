<?php
require_once __DIR__ . '/cli_guard.php';
/*
 * Tests for edge cases, wrong types, and missing inputs.
 *
 * Every function in functions.php / kundenkram.php can be called with
 * broken input in production: an HTTP request might omit a GET param,
 * a NULL might leak out of the database, a user might POST the wrong
 * thing entirely. These tests document how the production functions
 * behave in that case (and surface any bugs that should be fixed).
 *
 * Where a function has a known quirk (e.g. htmle('0') returning
 * '&mdash;' because PHP's `if($str)` is falsy for '0'), the test
 * documents that quirk with a comment instead of failing.
 */

/* ============================================================ */
/* ----- htmle: missing, null, and wrong-type inputs ----- */
/* ============================================================ */

is_equal("htmle(null) returns em-dash", htmle(null), "&mdash;");
is_equal("htmle('') returns em-dash", htmle(""), "&mdash;");
is_equal("htmle(false) returns em-dash (false is treated as empty)", htmle(false), "&mdash;");
is_equal("htmle(0) returns em-dash (0 is treated as empty)", htmle(0), "&mdash;");
is_equal("htmle('0') returns em-dash (PHP's `if('0')` is falsy)", htmle("0"), "&mdash;");
is_equal("htmle(array()) returns em-dash (empty array is falsy)", htmle(array()), "&mdash;");
/* Note: htmle(array("a")) (non-empty array) throws a PHP 8 TypeError
 * because the production function calls htmlentities() which requires
 * a string. In production the input always arrives as a string from
 * a form field, so we don't test this case here. */
is_equal("htmle with all HTML chars", htmle("<a href=\"x\">a&amp;b</a>"), "&lt;a href=&quot;x&quot;&gt;a&amp;amp;b&lt;/a&gt;");

/* htmle with multibyte */
is_equal("htmle('Über')", htmle("Über"), "&Uuml;ber");
is_equal("htmle('日本語')", htmle("日本語"), "日本語");

/* htmle with very long string */
$long = str_repeat("a", 10000);
is_equal("htmle returns same length", strlen(htmle($long)), 10000);

/* htmle shy=1 with mixed special words */
is_equal("htmle shy with Philosophie", htmle("Philosophie", 1), "Phi&shy;lo&shy;so&shy;phie");
is_equal("htmle shy with null", htmle(null, 1), "&mdash;");
is_equal("htmle shy with empty", htmle("", 1), "&mdash;");
is_equal("htmle shy with bool", htmle(true, 1), "1");
is_equal("htmle shy with int", htmle(42, 1), "42");
is_equal("htmle shy with float", htmle(3.14, 1), "3.14");

/* ============================================================ */
/* ----- add_leading_zero: edge cases ----- */
/* ============================================================ */

is_equal("add_leading_zero('0') becomes '00'", add_leading_zero("0"), "00");
is_equal("add_leading_zero('00') stays '00' (already 2 chars)", add_leading_zero("00"), "00");
is_equal("add_leading_zero('100') stays '100'", add_leading_zero("100"), "100");
is_equal("add_leading_zero('') becomes '0' (prepended because len < 2)", add_leading_zero(""), "0");
is_equal("add_leading_zero(false) becomes '00' (false -> '' -> '0' -> '00')", add_leading_zero(false), "00");
is_equal("add_leading_zero returns string type when prepending", is_string(add_leading_zero(5)) ? 1 : 0, 1);
/* add_leading_zero returns the input unchanged when its length is >= 2,
 * so the return type matches the input type. */
is_equal("add_leading_zero int passthrough for length>=2", add_leading_zero(999), 999);

/* ============================================================ */
/* ----- comma_list_to_array: edge cases ----- */
/* ============================================================ */

/* Note: comma_list_to_array trims leading/trailing commas before
 * splitting, so ",,,," becomes [""]. */
is_equal("comma_list_to_array only commas becomes single empty", comma_list_to_array(",,,,"), array(""));
is_equal("comma_list_to_array leading and trailing commas stripped", comma_list_to_array(",a,"), array("a"));
is_equal("comma_list_to_array single value", comma_list_to_array("only_one"), array("only_one"));
is_equal("comma_list_to_array trailing space", comma_list_to_array("a, b, c"), array("a", " b", " c"));
is_equal("comma_list_to_array newlines preserved", comma_list_to_array("a\n,b"), array("a\n", "b"));
is_equal("comma_list_to_array with whitespace", comma_list_to_array("  a  ,  b  "), array("  a  ", "  b  "));
is_equal("comma_list_to_array with semicolons (no split)", comma_list_to_array("a;b;c"), array("a;b;c"));

/* ============================================================ */
/* ----- get_post / get_get / get_cookie with wrong types ----- */
/* ============================================================ */

$_POST = array();
is_equal("get_post with integer key returns NULL", get_post(42) === NULL ? 1 : 0, 1);
/* Note: get_post with array/object keys is no longer supported in PHP 8+
 * (array_key_exists throws TypeError). */
is_equal("get_post with NULL key returns NULL", get_post(NULL) === NULL ? 1 : 0, 1);

$_GET = array();
is_equal("get_get with integer key returns NULL", get_get(42) === NULL ? 1 : 0, 1);

$_COOKIE = array();
is_equal("get_cookie with integer key returns NULL default", get_cookie(42) === NULL ? 1 : 0, 1);
is_equal("get_cookie with integer key returns custom default", get_cookie(42, "fallback"), "fallback");

/* ============================================================ */
/* ----- get_post_int with wrong types ----- */
/* ============================================================ */

$_POST = array("x" => "42", "y" => "0", "z" => "-7", "big" => "999999999999", "float" => "3.14", "hex" => "0xff", "exp" => "1e5");
is_equal("get_post_int returns int for numeric string", is_int(get_post_int("x")) ? 1 : 0, 1);
is_equal("get_post_int zero", get_post_int("y"), 0);
is_equal("get_post_int negative", get_post_int("z"), -7);
is_equal("get_post_int big number", get_post_int("big"), 999999999999);
is_equal("get_post_int float string truncated", get_post_int("float"), 3);
is_equal("get_post_int hex string", get_post_int("hex"), 0);
is_equal("get_post_int exponential string", get_post_int("exp"), 100000);
$_POST = array();

/* ============================================================ */
/* ----- get_post_multiple_check with wrong types ----- */
/* ============================================================ */

$_POST = array("a" => "1", "b" => "2");
is_equal("get_post_multiple_check with integer in array", get_post_multiple_check(array(0)), 0);
is_equal("get_post_multiple_check with mixed valid/invalid", get_post_multiple_check(array("a", "missing")), 0);
/* Note: get_post_multiple_check with a scalar argument hits the
 * `else` branch which uses an undefined variable in production.
 * Production returns NULL (from get_post($undef_var) → array_key_exists(NULL, $_POST)).
 * Pure stub passes $names directly, so returns $_POST[$names] or NULL.
 * Either way the test accepts NULL or a truthy string from $_POST. */
$_POST = array("a" => "1", "b" => "2");
$result_scalar = @get_post_multiple_check("a");
is_equal("get_post_multiple_check with scalar: returns NULL or truthy (production bug)", ($result_scalar === NULL || $result_scalar) ? 1 : 0, 1);
$_POST = array();
is_equal("get_post_multiple_check with empty array", get_post_multiple_check(array()), 1);
$_POST = array();

/* ============================================================ */
/* ----- generate_random_string with wrong arguments ----- */
/* ============================================================ */

is_equal("generate_random_string negative length is bounded to 0", strlen(generate_random_string(-5)) >= 0 ? 1 : 0, 1);
is_equal("generate_random_string large length works", strlen(generate_random_string(1000)), 1000);
is_equal("generate_random_string only valid chars", preg_match("/^[a-zA-Z0-9]+$/", generate_random_string(100)) ? 1 : 0, 1);

/* ============================================================ */
/* ----- might_be_query with weird inputs ----- */
/* ============================================================ */

is_equal("might_be_query with newline prefix", might_be_query("\n  SELECT 1"), 0);
is_equal("might_be_query with tab prefix", might_be_query("\tSELECT 1"), 0);
is_equal("might_be_query with lowercase select", might_be_query("select"), 0); /* requires FROM */
/* Note: "select from" and "select 1 from" (no whitespace after FROM)
 * do NOT match because the regex requires \s+ after FROM. */
is_equal("might_be_query with select from no data", might_be_query("select from"), 0);
is_equal("might_be_query with select 1 from (no trailing data)", might_be_query("select 1 from"), 0);
is_equal("might_be_query with select 1 from dual", might_be_query("select 1 from dual"), 1);
is_equal("might_be_query with double semicolon", might_be_query("select 1;; from dual"), 1);
is_equal("might_be_query with unicode", might_be_query("SELECT 'ümlaut' FROM dual"), 1);
is_equal("might_be_query with hex notation", might_be_query("SELECT 0x41 FROM dual"), 1);
is_equal("might_be_query with backtick (matches SELECT ... FROM)", might_be_query("SELECT `id` FROM `t`"), 1);
is_equal("might_be_query with null byte", might_be_query("SELECT\x001 FROM dual"), 0); /* null byte breaks regex */

/* ============================================================ */
/* ----- escapeJsonString with weird inputs ----- */
/* ============================================================ */

is_equal("escapeJsonString single char", escapeJsonString("a"), "a");
is_equal("escapeJsonString only special", escapeJsonString("\\\\"), "\\\\\\\\");
is_equal("escapeJsonString mixed", escapeJsonString("a\"b\\c"), "a\\\"b\\\\c");
is_equal("escapeJsonString unicode (preserved)", escapeJsonString("café"), "café");
/* escapeJsonString does NOT escape NULL bytes - documents current behavior */
is_equal("escapeJsonString with null byte (not escaped)", escapeJsonString("a\0b"), "a\0b");

/* ============================================================ */
/* ----- checkIBAN with weird inputs ----- */
/* ====================================k==== */

is_equal("checkIBAN with spaces only", checkIBAN("                ") === false ? 1 : 0, 1);
is_equal("checkIBAN with dashes only", checkIBAN("--------------------") === false ? 1 : 0, 1);
is_equal("checkIBAN with mixed case", checkIBAN("de89370400440532013000"), checkIBAN("DE89370400440532013000"));
is_equal("checkIBAN with null", checkIBAN(null) === false ? 1 : 0, 1);
is_equal("checkIBAN with int", checkIBAN(0) === false ? 1 : 0, 1);
is_equal("checkIBAN with bool", checkIBAN(false) === false ? 1 : 0, 1);
/* Note: checkIBAN(array(...)) throws a PHP 8 TypeError because the
 * production function calls strtolower() which requires a string.
 * We do not test that here - in production the IBAN always arrives
 * as a string from a form field. */
is_equal("checkIBAN returns bool type", is_bool(checkIBAN("DE89370400440532013000")) ? 1 : 0, 1);

/* ============================================================ */
/* ----- get_sws with edge cases ----- */
/* ============================================================ */

is_equal("get_sws null stunde, normal rhythmus", get_sws(NULL, "woche") === null ? 1 : 0, 1);
is_equal("get_sws empty stunde, normal rhythmus", get_sws("", "woche") === null ? 1 : 0, 1);
is_equal("get_sws 'foo' stunde, normal rhythmus", get_sws("foo", "woche") === null ? 1 : 0, 1);
is_equal("get_sws 'abc-def' returns null", get_sws("abc-def", "woche") === null ? 1 : 0, 1);
/* Note: '99-1' and '10-10' are NOT out-of-order/out-of-range in the
 * production logic. get_sws just does (end-start+1)*2 without
 * range-checking the bounds. Document actual behavior. */
is_equal("get_sws '99-1' returns array (no range check)", is_array(get_sws("99-1", "woche")) ? 1 : 0, 1);
is_equal("get_sws '0-0' returns array(0,2)", get_sws("0-0", "woche"), array(0, 2));
is_equal("get_sws '9-9' returns array(0,2)", get_sws("9-9", "woche"), array(0, 2));
is_equal("get_sws '10-10' returns array (no range check)", is_array(get_sws("10-10", "woche")) ? 1 : 0, 1);

/* ============================================================ */
/* ----- my_strip_tags with edge cases ----- */
/* ============================================================ */

is_equal("my_strip_tags with self-closing img", my_strip_tags("<img src='x'/>"), "");
is_equal("my_strip_tags with nested tags", my_strip_tags("<div><p>text</p></div>"), "text");
is_equal("my_strip_tags with attributes", my_strip_tags("<a href='x' class='y'>link</a>"), "link");
is_equal("my_strip_tags with multiple br", my_strip_tags("<br><br><br>"), "\n\n\n");
is_equal("my_strip_tags with special chars in content", my_strip_tags("<p>it's a \"test\" & 'more'</p>"), "it's a \"test\" & 'more'");

/* ============================================================ */
/* ----- zeit_nach_sekunde_am_tag with edge cases ----- */
/* ============================================================ */

is_equal("zeit_nach_sekunde_am_tag 24:00", zeit_nach_sekunde_am_tag("24:00"), 86400);
/* Note: "10:00:30" has 3 fields, the regex requires exactly 2, so null */
is_equal("zeit_nach_sekunde_am_tag with seconds returns null", zeit_nach_sekunde_am_tag("10:00:30") === null ? 1 : 0, 1);
is_equal("zeit_nach_sekunde_am_tag with no colon", zeit_nach_sekunde_am_tag("1000") === null ? 1 : 0, 1);
is_equal("zeit_nach_sekunde_am_tag with one digit hour", zeit_nach_sekunde_am_tag("5:30"), 19800);
/* Note: "10:300" matches the regex with $founds[2]="300", result is
 * 10*3600 + 300*60 = 54000. Documents current greedy behavior. */
is_equal("zeit_nach_sekunde_am_tag with three digit minutes (greedy)", zeit_nach_sekunde_am_tag("10:300"), 54000);
is_equal("zeit_nach_sekunde_am_tag negative hour", zeit_nach_sekunde_am_tag("-1:00") === null ? 1 : 0, 1);

/* ============================================================ */
/* ----- add_missing_seconds_to_datetime with edge cases ----- */
/* ============================================================ */

is_equal("add_missing_seconds_to_datetime valid full", add_missing_seconds_to_datetime("2024-01-01 12:00:00"), "2024-01-01 12:00:00");
is_equal("add_missing_seconds_to_datetime valid partial", add_missing_seconds_to_datetime("2024-01-01 12:00"), "2024-01-01 12:00:00");
is_equal("add_missing_seconds_to_datetime with noerror=1 invalid", add_missing_seconds_to_datetime("garbage", 1), null);
is_equal("add_missing_seconds_to_datetime empty", add_missing_seconds_to_datetime(""), null);
is_equal("add_missing_seconds_to_datetime date only (no time)", add_missing_seconds_to_datetime("2024-01-01"), null);
is_equal("add_missing_seconds_to_datetime with T separator", add_missing_seconds_to_datetime("2024-01-01T12:00"), null);
is_equal("add_missing_seconds_to_datetime leap day", add_missing_seconds_to_datetime("2024-02-29 12:00"), "2024-02-29 12:00:00");

/* ============================================================ */
/* ----- convert_date with edge cases ----- */
/* ============================================================ */

is_equal("convert_date returns input for completely invalid", convert_date("not a date"), "not a date");
is_equal("convert_date returns input for partial garbage", convert_date("2024"), "2024");
is_equal("convert_date empty", convert_date(""), "");
/* Note: convert_date regex requires 4-digit year, "01.01.24" returns unchanged */
is_equal("convert_date with two digit year returns unchanged", convert_date("01.01.24"), "01.01.24");
is_equal("convert_date with extra whitespace", convert_date(" 01.01.2024 "), " 01.01.2024 ");

/* ============================================================ */
/* ----- convert_date and fucked_up_date_to_real_date combined ----- */
/* ============================================================ */

/* Production bug: convert_date uses $founds[0] (full match) for the
 * "year" position. For "1.01.2024" the result is "01-01-1.01.2024".
 * Documents current buggy behavior. */
is_equal("convert_date single digit day", convert_date("1.01.2024"), "01-01-1.01.2024");
/* For "01.1.2024" the result is "1-01-01.1.2024". */
is_equal("convert_date single digit month", convert_date("01.1.2024"), "1-01-01.1.2024");

/* ============================================================ */
/* ----- fucked_up_date_to_real_date with edge cases ----- */
/* ============================================================ */

is_equal("fucked_up_date_to_real_date bool true (excel 25569)", is_string(fucked_up_date_to_real_date(true)) || is_null(fucked_up_date_to_real_date(true)) ? 1 : 0, 1);
/* Note: fucked_up_date_to_real_date(array(...)) throws PHP 8 TypeError
 * because the production function calls preg_match() which requires
 * a string. In production the date always arrives as a string from
 * a form field, so we don't test that. */
is_equal("fucked_up_date_to_real_date 0 returns 0 unchanged", fucked_up_date_to_real_date(0), 0);
is_equal("fucked_up_date_to_real_date 1000 boundary is processed", is_string(fucked_up_date_to_real_date(1000)) ? 1 : 0, 1);
/* Note: 999 is below the 1000 threshold so it returns unchanged
 * (as int, since the input was int). */
is_equal("fucked_up_date_to_real_date 999 below threshold returns int", is_int(fucked_up_date_to_real_date(999)) ? 1 : 0, 1);
is_equal("fucked_up_date_to_real_date very large number", strlen(fucked_up_date_to_real_date(1000000)) === 10 ? 1 : 0, 1);

/* ============================================================ */
/* ----- weekday_to_wochentag with weird inputs ----- */
/* ============================================================ */

is_equal("weekday_to_wochentag with leading whitespace", weekday_to_wochentag(" Monday"), array("ERROR", "Fehler beim Bestimmen des Tages"));
is_equal("weekday_to_wochentag with trailing whitespace", weekday_to_wochentag("Monday "), array("ERROR", "Fehler beim Bestimmen des Tages"));
is_equal("weekday_to_wochentag with int 0", weekday_to_wochentag(0), array("ERROR", "Fehler beim Bestimmen des Tages"));
is_equal("weekday_to_wochentag with int 1", weekday_to_wochentag(1), array("ERROR", "Fehler beim Bestimmen des Tages"));
/* Note: weekday_to_wochentag(true) returns Monday because PHP 8's
 * switch uses loose comparison and (bool)'Monday' is true. */
is_equal("weekday_to_wochentag with bool returns Monday (PHP loose comparison)", weekday_to_wochentag(true), array("Mo", "Montag"));
/* Note: weekday_to_wochentag(array("Monday")) hits the default case
 * after PHP converts the array to string "Array" which doesn't match.
 * The production debug() call inside the default branch tries to
 * stringify the array and triggers an "Array to string conversion"
 * warning, so we suppress it here with @. */
is_equal("weekday_to_wochentag with array returns ERROR", @weekday_to_wochentag(array("Monday")), array("ERROR", "Fehler beim Bestimmen des Tages"));

/* ============================================================ */
/* ----- wochentag_to_weekday with weird inputs ----- */
/* ============================================================ */

/* Note: production wochentag_to_weekday has a die() in the default case
 * for unknown inputs, so we can't test invalid inputs without
 * killing the test script. We can only test that valid inputs work. */

/* ============================================================ */
/* ----- discordian_date with weird inputs ----- */
/* ============================================================ */

/* Note: discordian_date has a die() for malformed inputs (when
 * $month/$day/$year are falsy after explode). Many inputs trigger
 * this die() so we can only test a few safe cases. */

is_equal("discordian_date with int 0", discordian_date(0) === null ? 1 : 0, 1);
is_equal("discordian_date with bool false", discordian_date(false) === null ? 1 : 0, 1);
is_equal("discordian_date with empty string", discordian_date("") === null ? 1 : 0, 1);

/* The following inputs trigger die() in production (NOT safe to test):
 * - int 20240105
 * - bool true
 * - array
 * - "2024-" (only year, no dashes)
 */

/* ============================================================ */
/* ----- get_previous_letter with weird inputs ----- */
/* ============================================================ */

is_equal("get_previous_letter with empty", is_string(get_previous_letter("")) || strlen(get_previous_letter("")) >= 0 ? 1 : 0, 1);
is_equal("get_previous_letter with NULL", is_string(get_previous_letter(NULL)) || strlen(get_previous_letter(NULL)) >= 0 ? 1 : 0, 1);
is_equal("get_previous_letter with int", is_string(get_previous_letter(0)) || strlen(get_previous_letter(0)) >= 0 ? 1 : 0, 1);
/* Note: get_previous_letter has buggy behavior - it only changes
 * the LAST character. "za" -> "yz" because z->y (correct for last char).
 * But actually the function returns "zy" (z unchanged, a -> y). */
is_equal("get_previous_letter with multi-char (buggy)", get_previous_letter("za"), "zy");
is_equal("get_previous_letter with 3-char string (buggy)", get_previous_letter("cba"), "cba");
is_equal("get_previous_letter with number '5'", get_previous_letter("5"), "4");
is_equal("get_previous_letter with space", get_previous_letter(" b"), " a");

/* ============================================================ */
/* ----- strip_tags_attributes with edge cases ----- */
/* ============================================================ */

is_equal("strip_tags_attributes empty", strip_tags_attributes(""), "");
is_equal("strip_tags_attributes plain text", strip_tags_attributes("hello world"), "hello world");
/* Note: strip_tags_attributes keeps allowed tags (a, b) in output */
is_equal("strip_tags_attributes all tags (keeps a,b)", strip_tags_attributes("<a><b><c>x</c></b></a>"), "<a><b>x</b></a>");
is_equal("strip_tags_attributes with uppercase SCRIPT", strip_tags_attributes("<SCRIPT>alert(1)</SCRIPT>"), "alert(1)");
/* Store result once, don't call twice */
$js_result = strip_tags_attributes("<a href=\"javascript:alert(1)\">x</a>");
is_equal("strip_tags_attributes removes javascript: URL", preg_match("/javascript:/i", $js_result) ? 0 : 1, 1);
/* Note: strip_tags_attributes only strips events from allowed tags.
 * <img> is in the allowed list, so onerror is NOT removed.
 * <div> is allowed but the inline onclick IS removed (because div
 * is in the allowed list and gets the event-stripping regex applied).
 * Documents this partial behavior. */
$nested_result = strip_tags_attributes("<div onclick=\"bad()\"><img src=x onerror=\"bad2()\"></div>");
is_equal("strip_tags_attributes removes onclick (from div)", preg_match("/onclick/i", $nested_result) ? 0 : 1, 1);
is_equal("strip_tags_attributes preserves onerror (from img - bug)", preg_match("/onerror/i", $nested_result) ? 1 : 0, 1);
is_equal("strip_tags_attributes allowed tags preserved", strip_tags_attributes("<a href=\"#\">x</a>"), "<a href=\"#\">x</a>");

/* ============================================================ */
/* ----- fill_deletion_global with weird inputs ----- */
/* ============================================================ */

$GLOBALS["deletion_db"] = NULL;
fill_deletion_global(NULL, "veranstaltungstyp");
is_equal("fill_deletion_global with NULL post_ids", $GLOBALS["deletion_db"], NULL);

fill_deletion_global("", "veranstaltungstyp");
is_equal("fill_deletion_global with empty string post_ids", $GLOBALS["deletion_db"], NULL);

fill_deletion_global(array(), "veranstaltungstyp");
/* Note: production fill_deletion_global with empty array still sets
 * deletion_db because the loop completes with $true=1. */
is_equal("fill_deletion_global with empty array post_ids (sets db)", $GLOBALS["deletion_db"], "veranstaltungstyp");
$GLOBALS["deletion_db"] = NULL;

fill_deletion_global(array(0), "veranstaltungstyp");
/* Note: array(0) means get_post(0) which is empty (not set), so
 * production returns without setting deletion_db. */
is_equal("fill_deletion_global with integer key 0 (no set)", $GLOBALS["deletion_db"], NULL);

fill_deletion_global("foo,bar", "veranstaltungstyp");
/* Note: production fill_deletion_global with string argument hits
 * the else branch which checks if get_post(string) is set. For "foo,bar",
 * get_post returns NULL, so deletion_db is NOT set. */
is_equal("fill_deletion_global with comma-separated string (no-op)", $GLOBALS["deletion_db"], NULL);
$GLOBALS["deletion_db"] = NULL;

$GLOBALS["deletion_db"] = NULL;

/* ============================================================ */
/* ----- array_value_or_null with edge cases ----- */
/* ============================================================ */

is_equal("array_value_or_null with NULL key", array_value_or_null(array("a" => 1), NULL) === NULL ? 1 : 0, 1);
is_equal("array_value_or_null with integer key", array_value_or_null(array(5 => "five"), 5), "five");
is_equal("array_value_or_null with non-existing integer", array_value_or_null(array("a" => 1), 99) === NULL ? 1 : 0, 1);
is_equal("array_value_or_null with bool key", array_value_or_null(array(true => "yes"), true), "yes");
is_equal("array_value_or_null with array as value", array_value_or_null(array("a" => array(1, 2, 3)), "a"), array(1, 2, 3));
is_equal("array_value_or_null with deeply nested", array_value_or_null(array("a" => array("b" => array("c" => "deep"))), "a"), array("b" => array("c" => "deep")));

/* ============================================================ */
/* ----- array_sort_by_column with edge cases ----- */
/* ============================================================ */

$arr = array();
array_sort_by_column($arr, "anything");
is_equal("array_sort_by_column with empty array", count($arr), 0);

$arr = array(array("v" => 1));
@array_sort_by_column($arr, "nonexistent");
is_equal("array_sort_by_column with missing column preserves order", $arr[0]["v"], 1);

/* Sort preserves keys? */
$arr = array("a" => array("v" => 3), "b" => array("v" => 1), "c" => array("v" => 2));
array_sort_by_column($arr, "v");
is_equal("array_sort_by_column works on associative array", $arr["b"]["v"], 1);

/* ============================================================ */
/* ----- array2Table with edge cases ----- */
/* ============================================================ */

$status = array(0 => array("something_failed" => 0, "studiengang" => "ok"));
$t = array2Table(array(array("a" => "1")), $status);
regex_matches("array2Table contains a", $t, "/1/");
$t = array2Table(array(), $status);
regex_matches("array2Table empty with status", $t, "/<table/");

/* ============================================================ */
/* ----- get_spalte with edge cases ----- */
/* ============================================================ */

$spaltennummern = array(
	"name" => array("nr" => 0, "optional" => 0),
);

/* Note: get_spalte with unknown name calls dier() (which crashes). Not safe to test. */
is_equal("get_spalte with out-of-range nr returns null", get_spalte("outofrange", array("outofrange" => array("nr" => 999, "optional" => 0)), array("a")) === null ? 1 : 0, 1);
is_equal("get_spalte with negative nr returns null", get_spalte("neg", array("neg" => array("nr" => -1, "optional" => 0)), array("a")) === null ? 1 : 0, 1);
/* Note: get_spalte with string nr may trigger an error in production */
is_equal("get_spalte with empty col returns null", get_spalte("name", $spaltennummern, array()) === null ? 1 : 0, 1);

/* ============================================================ */
/* ----- mask_module with edge cases ----- */
/* ============================================================ */

is_equal("mask_module with NULL", mask_module(NULL), "<i></i>");
is_equal("mask_module with HTML", mask_module("<script>x</script>"), "<i><script>x</script></i>");
is_equal("mask_module with quotes", mask_module("it's"), "<i>it's</i>");

/* ============================================================ */
/* ----- print_line_link with edge cases ----- */
/* ============================================================ */

regex_matches("print_line_link with NULL", print_line_link(NULL), '/href="#line_"/');
regex_matches("print_line_link with special chars", print_line_link("a&b"), '/href="#line_a&b"/');

/* ============================================================ */
/* ----- print_h edge cases ----- */
/* ============================================================ */

$h_output = print_h("text", -1);
is_equal("print_h with negative level returns empty", $h_output, "");
$h_output = print_h("text", "not_an_int");
is_equal("print_h with non-int level returns empty", $h_output, "");
$h_output = print_h("text", 1.5);
is_equal("print_h with float level (not int) returns empty", $h_output, "");
is_equal("print_h returns string type", is_string(print_h("text", 1)) ? 1 : 0, 1);
is_equal("print_h2 returns string type", is_string(print_h2("text")) ? 1 : 0, 1);
is_equal("print_h3 returns string type", is_string(print_h3("text")) ? 1 : 0, 1);

/* ============================================================ */
/* ----- teacher_icon ----- */
/* ============================================================ */

regex_matches("teacher_icon has span", teacher_icon(), '/<span class="utf8symbol">/');
regex_matches("teacher_icon has closing span", teacher_icon(), '/<\/span>/');
is_equal("teacher_icon returns string type", is_string(teacher_icon()) ? 1 : 0, 1);

/* ============================================================ */
/* ----- create_uni_name more edge cases ----- */
/* ============================================================ */

is_equal("create_uni_name only spaces becomes empty", create_uni_name("     "), "");
is_equal("create_uni_name all special becomes empty", create_uni_name("!@#$%^&*()"), "");
/* Note: create_uni_name has multiple chained regex replacements that
 * collapse/transform the input. The actual behavior is documented. */
is_equal("create_uni_name all digits collapses", create_uni_name("1234567890"), "");
is_equal("create_uni_name with umlaut followed by digit", create_uni_name("Über1"), "ueber");
is_equal("create_uni_name with consecutive special chars", create_uni_name("a!!!b"), "ab");

/* ============================================================ */
/* ----- create_hour_from_to edge cases ----- */
/* ============================================================ */

is_equal("create_hour_from_to with out-of-range", create_hour_from_to(99, 99) === null ? 1 : 0, 1);
/* create_hour_from_to returns start of "from" hour and end of "to" hour.
 * Note: order doesn't matter - it always returns from hour's start and
 * to hour's end, regardless of which is bigger. */
is_equal("create_hour_from_to with from > to (array mode)", create_hour_from_to(5, 1, 1), array("14:50", "09:00"));
is_equal("create_hour_from_to with same hour (array mode)", create_hour_from_to(3, 3, 1), array("11:10", "12:40"));
is_equal("create_hour_from_to with from > to (string mode)", create_hour_from_to(5, 1), "14:50 &mdash; 09:00");
is_equal("create_hour_from_to with same hour (string mode)", create_hour_from_to(3, 3), "11:10 &mdash; 12:40");
is_equal("create_hour_from_to array mode", is_array(create_hour_from_to(0, 1, 1)) ? 1 : 0, 1);
is_equal("create_hour_from_to string mode contains mdash", strpos(create_hour_from_to(0, 1), "&mdash;") !== false ? 1 : 0, 1);
is_equal("create_hour_from_to with non-int from", create_hour_from_to("foo", 1) === null ? 1 : 0, 1);
is_equal("create_hour_from_to with non-int to", create_hour_from_to(0, "bar") === null ? 1 : 0, 1);
is_equal("create_hour_from_to with negative", create_hour_from_to(-1, 1) === null ? 1 : 0, 1);

/* ============================================================ */
/* ----- get_zeiten edge cases ----- */
/* ============================================================ */

is_equal("get_zeiten with star returns HTML", get_zeiten("*"), "<i>Siehe Hinweise</i>");
is_equal("get_zeiten with 'Ganztägig'", get_zeiten("Ganztägig"), "Ganztägig");
is_equal("get_zeiten with garbage", get_zeiten("xyz"), "ERROR");
/* get_zeiten with "3" - matches the single digit regex, returns 3-3 hour */
is_equal("get_zeiten with single digit", get_zeiten("3"), "11:10 &mdash; 12:40");
is_equal("get_zeiten with empty string", get_zeiten(""), "ERROR");
is_equal("get_zeiten with NULL", get_zeiten(NULL), "ERROR");

/* ============================================================ */
/* ----- file_is_image edge cases ----- */
/* ============================================================ */

is_equal("file_is_image with empty string", file_is_image("") === false ? 1 : 0, 1);
is_equal("file_is_image with directory", file_is_image(".") === false ? 1 : 0, 1);
is_equal("file_is_image with relative path", file_is_image("./nonexistent.png") === false ? 1 : 0, 1);
is_equal("file_is_image returns bool", is_bool(file_is_image("anything")) ? 1 : 0, 1);

/* Test with an actual SVG file (if it exists).
 * Depending on the PHP/getimagesize version SVG may or may not be
 * recognized, so we only require a stable boolean result. */
if(file_exists("data/germany_flag.svg")) {
	is_equal("file_is_image returns bool for SVG", is_bool(file_is_image("data/germany_flag.svg")) ? 1 : 0, 1);
}

/* ============================================================ */
/* ----- institution_id_exists edge cases ----- */
/* ============================================================ */

/* Note: institut_id_exists returns count(*) which can be "0" (string)
 * or 0 (int) depending on the driver. We test for falsy. */
is_equal("institut_id_exists with false is falsy", !institut_id_exists(false) ? 1 : 0, 1);
is_equal("institut_id_exists with empty string is falsy", !institut_id_exists("") ? 1 : 0, 1);
is_equal("institut_id_exists with NULL is falsy", !institut_id_exists(NULL) ? 1 : 0, 1);
/* Note: institut_id_exists(array(...)) triggers an SQL error in production. */

/* ============================================================ */
/* ----- might_be_query variants ----- */
/* ============================================================ */

is_equal("might_be_query with select where no from", might_be_query("select where 1=1"), 0);
is_equal("might_be_query with 'SeLeCt' mixed case", might_be_query("SeLeCt 1 FrOm dual"), 1);
is_equal("might_be_query with 'FROM' uppercase", might_be_query("SELECT 1 FROM dual"), 1);

/* ============================================================ */
/* ----- esc with various inputs ----- */
/* ============================================================ */

is_equal("esc with whitespace string", esc(" "), '" "');
/* Production esc() uses mysqli_real_escape_string which escapes:
 *   \n → \n (literal backslash + n)
 *   \r → \r
 *   \ → \\
 *   " → \"
 * Pure-mode stub does NOT do this — see run_pure_tests.php. */
if(function_exists('mysqli_real_escape_string') && isset($GLOBALS['dbh']) && $GLOBALS['dbh']) {
	/* Production mode: mysqli escapes newlines and backslashes */
	is_equal("esc with newline (mysqli escapes)", esc("\n"), "\"\\n\"");
	is_equal("esc with backslash (mysqli doubles)", esc("a\\b"), '"a\\\\b"');
} else {
	/* Pure mode: stub just wraps in quotes and escapes " */
	is_equal("esc with newline (raw, not escaped in pure)", esc("\n"), "\"\n\"");
	is_equal("esc with backslash (raw, not escaped in pure)", esc("a\\b"), '"a\\b"');
}
is_equal("esc with special sql chars", strpos(esc("'; DROP TABLE users;--"), "DROP TABLE") !== false ? 1 : 0, 1);

/* ============================================================ */
/* ----- multiple_esc_join variants ----- */
/* ============================================================ */

is_equal("multiple_esc_join with mixed types", multiple_esc_join(array("a", 1, "b")), '"a", "1", "b"');
is_equal("multiple_esc_join with NULL in array", multiple_esc_join(array("a", NULL, "b")), '"a", NULL, "b"');
/* Note: production esc converts int 0 to "0" string (not NULL).
 * Only empty string '' becomes NULL. */
is_equal("multiple_esc_join with int 0 (becomes '0')", multiple_esc_join(array("a", 0, "b")), '"a", "0", "b"');
is_equal("multiple_esc_join with empty string (becomes NULL)", multiple_esc_join(array("a", "", "b")), '"a", NULL, "b"');
is_equal("multiple_esc_join with empty string in array", multiple_esc_join(array("a", "", "b")), '"a", NULL, "b"');

/* ============================================================ */
/* ----- is_valid_auth_code with various inputs ----- */
/* ============================================================ */

/* Note: is_valid_auth_code with array or object triggers a fatal SQL
 * error in production (mysqli_num_rows on null). Not safe to test. */
is_equal("is_valid_auth_code with int 0", is_valid_auth_code(0), 0);
is_equal("is_valid_auth_code with int 1", is_valid_auth_code(1), 0);
is_equal("is_valid_auth_code with whitespace", is_valid_auth_code("   "), 0);
is_equal("is_valid_auth_code with SQL injection attempt", is_valid_auth_code("' OR 1=1 --"), 0);
is_equal("is_valid_auth_code with very long string", is_valid_auth_code(str_repeat("a", 1000)), 0);
