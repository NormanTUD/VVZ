<?php
	$included_files = get_included_files();
	$included_files = array_map('basename', $included_files);

	if(!in_array('functions.php', $included_files)) {
		include_once('../functions.php');
	}

	if(!get_setting("x11_debugging_mode") && check_page_rights(get_page_id_by_filename(basename(__FILE__)))) { // Wichtig, damit Niemand ohne Anmeldung etwas ändern kann
?>
		<div id="merges">
			<?php print get_seitentext(); ?>
<?php
		include_once('hinweise.php');
			$requested_table = get_get_scalar('table');
			if($requested_table === null || $requested_table === '') {
				$tables = array();

				$query = 'SHOW TABLES';
				$result = rquery($query);

				while ($row = mysqli_fetch_row($result)) {
					$table = $row[0];

					if(table_has_mergeable_structure($table)) {
						$tables[] = $table;
					}
				}
?>
				Folgende Tabellen können bearbeitet werden:
				<ul>
<?php
					foreach ($tables as $this_table) {
?>
						<li><a href="admin?page=<?php print $GLOBALS['this_page_number']; ?>&table=<?php print htmlentities($this_table); ?>"><?php print htmle($this_table); ?></a></li>
<?php
					}
?>
				<ul>
<?php
			} else {
				if(preg_match('/^[a-z_0-9]+$/i', $requested_table)) {
					if(table_exists($GLOBALS['dbname'], $requested_table)) {
						if(table_has_mergeable_structure($requested_table)) {
							$columns = array();
							$col_result = rquery('SHOW COLUMNS FROM `'.str_replace('`', '``', $requested_table).'`');
							while ($col_row = mysqli_fetch_row($col_result)) {
								$columns[] = $col_row[0];
							}
							$label_expr = '`id`';
							if(in_array('name', $columns, true)) {
								$label_expr = '`name`';
							} else if(in_array('first_name', $columns, true) && in_array('last_name', $columns, true)) {
								$label_expr = 'CONCAT_WS(" ", `first_name`, `last_name`)';
							} else if(in_array('jahr', $columns, true) && in_array('typ', $columns, true)) {
								$label_expr = 'CONCAT(`jahr`, " ", `typ`)';
							} else if(in_array('abkuerzung', $columns, true)) {
								$label_expr = '`abkuerzung`';
							} else if(in_array('username', $columns, true)) {
								$label_expr = '`username`';
							} else if(in_array('bezeichnung', $columns, true)) {
								$label_expr = '`bezeichnung`';
							} else if(in_array('titel', $columns, true)) {
								$label_expr = '`titel`';
							}
							$table_expr = '`'.str_replace('`', '``', $requested_table).'`';
?>
							<form method="post" action="admin?page=<?php print $GLOBALS['this_page_number']; ?>&table=<?php print htmlentities($requested_table); ?>">
								<table>
									<tr>
										<th>&mdash;</th>
										<th>ID</th>
										<th>Name</th>
									</tr>
<?php
									$query = 'SELECT `id`, '.$label_expr.' FROM '.$table_expr.' ORDER BY '.$label_expr;
									$result = rquery($query);
									while ($row = mysqli_fetch_row($result)) {
	?>
									<tr>
										<td><input type="checkbox" name="merge_from[]" value="<?php print htmlentities($row[0]); ?>"><br></td>
										<td><?php print htmle($row[0]); ?></td>
										<td><?php print htmle($row[1]); ?></td>
									</tr>
<?php
									}
?>
								</table>
								<hr />
								... nach ...
								<hr />
								<table>
									<tr>
										<th>&mdash;</th>
										<th>ID</th>
										<th>Name</th>
									</tr>
<?php
									$query = 'SELECT `id`, '.$label_expr.' FROM '.$table_expr.' ORDER BY '.$label_expr;
									$result = rquery($query);
									while ($row = mysqli_fetch_row($result)) {
?>
									<tr>
										<td><input type="radio" name="merge_to" value="<?php print htmlentities($row[0]); ?>"><br></td>
										<td><?php print htmle($row[0]); ?></td>
										<td><?php print htmle($row[1]); ?></td>
									</tr>
<?php
									}
?>
								</table>
								<input type="submit" value="Mergen!" name="merge_data" />
							</form>
<?php
						} else {
							print "Die ausgewählte Tabelle ist nicht mergebar.";
						}
					} else {
						print "Die ausgewählte Tabelle existiert nicht.";
					}
				} else {
					print "Der Tabellenname hat falsche Zeichen!\n";
				}
			}
?>
			</div>
<?php
	}
?>
