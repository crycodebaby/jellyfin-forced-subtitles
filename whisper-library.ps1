#requires -Version 7.0
function Show-WhisperLibrary($owner, [switch]$Verify, [string]$VerifyStatus) {
    $scriptFile = Join-Path $PSScriptRoot 'subtitle-queue.mjs'
    $node = (Get-Command node.exe -ErrorAction Stop).Source
    $monitorFolder = Join-Path $PSScriptRoot 'runs/monitor'
    $ledgerPath = Join-Path $PSScriptRoot 'runs/queue/library-ledger.json'
    $queueLock = Join-Path $PSScriptRoot 'runs/queue/queue.lock'
    [void](New-Item -ItemType Directory -Force -Path $monitorFolder)
    $state = @{ worker = $null; mode = ''; status = ''; key = ''; result = $null; updating = $false; inventory = @(); dirty = $false }

    $dialog = [Windows.Forms.Form]::new()
    $dialog.Text = 'Jellyfin Forced Subtitles · Film-Untertitel'
    $dialog.ClientSize = [Drawing.Size]::new(1090, 770)
    $dialog.MinimumSize = [Drawing.Size]::new(1010, 700)
    $dialog.StartPosition = if ($owner) { 'CenterParent' } else { 'CenterScreen' }
    $dialog.AutoScaleMode = 'Dpi'
    $dialog.Font = [Drawing.Font]::new('Segoe UI', 10)
    $dialog.BackColor = [Drawing.ColorTranslator]::FromHtml('#141820')
    $dialog.ForeColor = [Drawing.ColorTranslator]::FromHtml('#F6F1EB')
    $panelColor = [Drawing.ColorTranslator]::FromHtml('#232B38')
    $accentColor = [Drawing.ColorTranslator]::FromHtml('#FFD28B')

    function Add-LibraryControl($type, $text, $x, $y, $width, $height, $parent = $dialog) {
        $control = New-Object "System.Windows.Forms.$type"
        $control.Text = $text
        $control.Bounds = [Drawing.Rectangle]::new($x, $y, $width, $height)
        if ($type -in 'Button','TextBox','ComboBox') {
            $control.BackColor = $panelColor
            $control.ForeColor = $dialog.ForeColor
        }
        if ($type -eq 'Button') { $control.FlatStyle = 'Flat' }
        $parent.Controls.Add($control)
        $control
    }

    function Add-LibraryGrid($x, $y, $width, $height, $columns, $parent = $dialog) {
        $grid = Add-LibraryControl DataGridView '' $x $y $width $height $parent
        $grid.ReadOnly = $true
        $grid.AllowUserToAddRows = $false
        $grid.AllowUserToDeleteRows = $false
        $grid.SelectionMode = 'FullRowSelect'
        $grid.RowHeadersVisible = $false
        $grid.AutoSizeColumnsMode = 'Fill'
        $grid.RowTemplate.Height = 25
        $grid.BackgroundColor = $panelColor
        $grid.DefaultCellStyle.BackColor = $panelColor
        $grid.DefaultCellStyle.ForeColor = $dialog.ForeColor
        $grid.DefaultCellStyle.SelectionBackColor = $accentColor
        $grid.DefaultCellStyle.SelectionForeColor = $dialog.BackColor
        $grid.EnableHeadersVisualStyles = $false
        $grid.ColumnHeadersDefaultCellStyle.BackColor = $dialog.BackColor
        $grid.ColumnHeadersDefaultCellStyle.ForeColor = $dialog.ForeColor
        foreach ($column in $columns) {
            $index = $grid.Columns.Add([string]$column[0], [string]$column[0])
            $grid.Columns[$index].FillWeight = $column[1]
            $grid.Columns[$index].SortMode = 'NotSortable'
        }
        $grid
    }

    $heading = Add-LibraryControl Label 'Untertitel vorbereiten' 20 15 650 38
    $heading.Font = [Drawing.Font]::new('Segoe UI Semibold', 22)
    $intro = Add-LibraryControl Label 'Laufwerk wählen, starten und später die Vorschläge prüfen. Alles läuft auf diesem PC.' 21 55 850 23
    $workbench = Add-LibraryControl Button 'Ausschnitt testen…' 893 24 177 32
    $workbench.Anchor = 'Top,Right'
    $null = Add-LibraryControl Label 'Filmlaufwerk' 20 86 110 28
    $drive = Add-LibraryControl ComboBox '' 131 85 77 30
    $drive.DropDownStyle = 'DropDownList'
    $start = Add-LibraryControl Button 'Untertitel vorbereiten' 220 82 210 37
    $start.BackColor = $accentColor
    $start.ForeColor = $dialog.BackColor
    $pick = Add-LibraryControl Button 'Einzelne Filme auswählen…' 442 82 212 37
    $stop = Add-LibraryControl Button 'Anhalten' 666 82 105 37
    $stop.Enabled = $false
    $status = Add-LibraryControl Label 'Bereit' 20 130 1048 26
    $status.Font = [Drawing.Font]::new('Segoe UI Semibold', 13)
    $status.AutoEllipsis = $true
    $status.Anchor = 'Top,Left,Right'
    $detail = Add-LibraryControl Label 'Wähle ein Laufwerk und starte die Vorbereitung.' 20 158 1050 23
    $detail.AutoEllipsis = $true
    $detail.Anchor = 'Top,Left,Right'
    $progress = Add-LibraryControl ProgressBar '' 20 187 1050 10
    $progress.Anchor = 'Top,Left,Right'
    $queueFilter = Add-LibraryControl ComboBox '' 20 204 222 29
    $queueFilter.DropDownStyle = 'DropDownList'
    $queueFilter.Items.AddRange(@('Alle Filme', 'Bereit zur Prüfung', 'Probleme', 'Läuft oder wartet'))
    $queueFilter.SelectedIndex = 0
    $nextReview = Add-LibraryControl Button 'Nächsten Entwurf prüfen' 827 201 243 34
    $nextReview.Anchor = 'Top,Right'
    $nextReview.Visible = $false
    $skipFilm = Add-LibraryControl Button 'Diesen Film überspringen' 255 201 217 34
    $skipFilm.Enabled = $false
    $queue = Add-LibraryGrid 20 242 1050 201 @(
        @('Film', 230), @('Status', 113), @('%', 36), @('Zeilen', 47), @('Unklar', 48), @('Hinweis', 170)
    )
    $queue.Anchor = 'Top,Left,Right'
    $queue.MultiSelect = $false
    $tabs = Add-LibraryControl TabControl '' 20 455 1050 254
    $tabs.Anchor = 'Top,Bottom,Left,Right'
    $reviewTab = [Windows.Forms.TabPage]::new('Film prüfen')
    $draftTab = [Windows.Forms.TabPage]::new('Untertitel bearbeiten')
    $historyTab = [Windows.Forms.TabPage]::new('Was passiert gerade?')
    $statsTab = [Windows.Forms.TabPage]::new('Laufwerksübersicht')
    $tabs.TabPages.AddRange(@($reviewTab, $draftTab, $historyTab, $statsTab))
    foreach ($tab in $tabs.TabPages) {
        $tab.BackColor = $dialog.BackColor
        $tab.ForeColor = $dialog.ForeColor
    }
    $reviewHint = Add-LibraryControl Label 'Oben einen fertigen Film auswählen.' 9 10 770 26 $reviewTab
    $reviewHint.Anchor = 'Top,Left,Right'
    $reviewHint.AutoEllipsis = $true
    $filter = Add-LibraryControl ComboBox '' 780 6 250 29 $reviewTab
    $filter.DropDownStyle = 'DropDownList'
    $filter.Anchor = 'Top,Right'
    $filter.Items.AddRange(@('Vorschläge und unklare Stellen', 'Nur unklare Stellen', 'Alle erkannten Zeilen'))
    $filter.SelectedIndex = 0
    $reviewGrid = Add-LibraryGrid 6 40 1025 180 @(
        @('Zeit', 62), @('Befund', 65), @('Original', 195), @('Deutsch', 195)
    ) $reviewTab
    $reviewGrid.Anchor = 'Top,Bottom,Left,Right'
    $reviewGrid.DefaultCellStyle.WrapMode = 'True'
    $reviewGrid.AutoSizeRowsMode = 'DisplayedCells'
    $draft = Add-LibraryControl TextBox '' 6 6 1025 211 $draftTab
    $draft.Anchor = 'Top,Bottom,Left,Right'
    $draft.Multiline = $true
    $draft.ScrollBars = 'Both'
    $draft.Font = [Drawing.Font]::new('Consolas', 11)
    $history = Add-LibraryControl TextBox '' 6 6 1025 211 $historyTab
    $history.Anchor = 'Top,Bottom,Left,Right'
    $history.Multiline = $true
    $history.ReadOnly = $true
    $history.ScrollBars = 'Vertical'
    $history.Text = 'Nach dem Start erscheinen hier die Arbeitsschritte mit Uhrzeit.'
    $statsHint = Add-LibraryControl Label 'Gezählt werden Filme, die der Monitor bearbeitet oder übersprungen hat.' 9 10 750 27 $statsTab
    $statsHint.Anchor = 'Top,Left,Right'
    $export = Add-LibraryControl Button 'Statistik exportieren…' 811 6 219 33 $statsTab
    $export.Anchor = 'Top,Right'
    $stats = Add-LibraryGrid 6 44 1025 175 @(
        @('Laufwerk', 68), @('Erfasst', 65), @('Transkribiert', 101), @('Zeilen', 65), @('Vorschläge', 85), @('Unklar', 65), @('Fehler', 64), @('Eingespielt', 90)
    ) $statsTab
    $stats.Anchor = 'Top,Bottom,Left,Right'
    $filmButton = Add-LibraryControl Button 'Film öffnen' 20 721 124 35
    $resultButton = Add-LibraryControl Button 'Ergebnisordner' 154 721 150 35
    $save = Add-LibraryControl Button 'Entwurf speichern' 615 721 185 35
    $publish = Add-LibraryControl Button 'Für Jellyfin freigeben…' 810 721 260 35
    $publish.BackColor = $accentColor
    $publish.ForeColor = $dialog.BackColor
    foreach ($button in $filmButton,$resultButton) { $button.Anchor = 'Bottom,Left' }
    foreach ($button in $save,$publish) { $button.Anchor = 'Bottom,Right' }
    $draft.Enabled = $false
    $filmButton.Enabled = $false
    $resultButton.Enabled = $false
    $save.Enabled = $false
    $publish.Enabled = $false
    $phaseLabels = @{
        'Wartet' = 'Wartet'
        'Film prüfen' = 'Tonspur prüfen'
        'Whisper analysiert' = 'Ton in Text umwandeln'
        'Deutsch vorbereiten' = 'Ins Deutsche übersetzen'
        'Ergebnis speichern' = 'Entwurf und Prüfliste speichern'
        'Zur Prüfung' = 'Bereit zur Prüfung'
        'Vorhandene deutsche Spur' = 'Schon eine deutsche Spur'
        'Keine Vorschläge' = 'Keine fremdsprachigen Stellen gefunden'
        'Übersprungen' = 'Bewusst übersprungen'
        'Prüfung nötig' = 'Problem beim Verarbeiten'
        'Unterbrochen' = 'Angehalten'
        'Eingespielt' = 'In Jellyfin verfügbar'
    }

    function Read-LibraryJson([string]$path) {
        if (!(Test-Path -LiteralPath $path -PathType Leaf)) { return }
        $sharing = [IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete
        $reader = [IO.StreamReader]::new([IO.File]::Open($path, 'Open', 'Read', $sharing), [Text.Encoding]::UTF8, $true)
        try { $reader.ReadToEnd() | ConvertFrom-Json -AsHashtable } finally { $reader.Dispose() }
    }

    # Separate monitor windows share one on-disk worker lock.
    function Get-LibraryQueueOwner {
        try {
            $ownerId = [int](Get-Content -LiteralPath $queueLock -Raw)
            if ($ownerId -gt 0) { return [bool](Get-Process -Id $ownerId -ErrorAction SilentlyContinue) }
        } catch { }
        return $false
    }

    function Update-LibraryButtons {
        $busy = [bool]$state.worker -or (!$Verify -and (Get-LibraryQueueOwner))
        $start.Enabled = [bool]$drive.SelectedItem -and !$busy
        $pick.Enabled = $start.Enabled
        $workbench.Enabled = !$busy
        $publish.Enabled = [bool]$state.result.folder -and !$busy -and [bool]$draft.Text.Trim()
    }

    function Start-LibraryWorker([string]$mode, [string[]]$arguments) {
        $info = [Diagnostics.ProcessStartInfo]::new($node)
        $info.UseShellExecute = $false
        $info.CreateNoWindow = $true
        $info.RedirectStandardOutput = $true
        $info.RedirectStandardError = $true
        $info.StandardOutputEncoding = [Text.Encoding]::UTF8
        $info.StandardErrorEncoding = [Text.Encoding]::UTF8
        $info.Environment['JFS_PWSH'] = Join-Path $PSHOME 'pwsh.exe'
        foreach ($argument in (@($scriptFile, $mode) + $arguments)) { $info.ArgumentList.Add($argument) }
        $state.mode = $mode
        $state.worker = [Diagnostics.Process]::Start($info)
        $state.stdout = $state.worker.StandardOutput.ReadToEndAsync()
        $state.stderr = $state.worker.StandardError.ReadToEndAsync()
        $start.Enabled = $false
        $pick.Enabled = $false
        $drive.Enabled = $false
        $workbench.Enabled = $false
        $publish.Enabled = $false
        $stop.Enabled = $mode -in 'drive','analyze'
    }

    function Get-DriveTotals {
        $ledger = Read-LibraryJson $ledgerPath
        foreach ($letter in $drive.Items) {
            $items = @($ledger.Values | Where-Object { $_.path -and $_.path.StartsWith([string]$letter, [StringComparison]::OrdinalIgnoreCase) })
            [pscustomobject][ordered]@{
                Laufwerk = $letter
                Erfasst = $items.Count
                Transkribiert = @($items | Where-Object transcribed).Count
                Zeilen = [long](($items | ForEach-Object { [long]$_.lines } | Measure-Object -Sum).Sum)
                'Vorschläge' = [long](($items | ForEach-Object { [long]$_.drafts } | Measure-Object -Sum).Sum)
                Unklar = [long](($items | ForEach-Object { [long]$_.unclear } | Measure-Object -Sum).Sum)
                Fehler = @($items | Where-Object error).Count
                Eingespielt = @($items | Where-Object phase -eq 'Eingespielt').Count
            }
        }
    }

    function Show-DriveTotals {
        $stats.Rows.Clear()
        foreach ($total in (Get-DriveTotals)) {
            [void]$stats.Rows.Add([object[]]@($total.PSObject.Properties.Value))
        }
        $stats.ClearSelection()
    }

    function Show-ReviewRows {
        $reviewGrid.Rows.Clear()
        $labels = @{ foreign = 'Vorschlag'; unclear = 'Unklar'; overlap = 'Überschneidung'; german = 'Deutsch' }
        foreach ($cue in $state.review) {
            if ($filter.SelectedIndex -lt 2 -and ($cue.status -eq 'german' -or ($filter.SelectedIndex -eq 1 -and $cue.status -eq 'foreign'))) { continue }
            $time = [TimeSpan]::FromMilliseconds($cue.start).ToString('hh\:mm\:ss\.fff')
            $finding = if ($cue.reason) { "$($labels[$cue.status]) · $($cue.reason)" } else { $labels[$cue.status] }
            [void]$reviewGrid.Rows.Add([object[]]@($time, $finding, $cue.original, $cue.de))
        }
    }

    function Select-Review {
        if ($state.updating) { return }
        $row = $queue.CurrentRow
        $item = if ($row) { $row.Tag }
        $folder = $item.folder
        $key = "$($item.path)|$folder"
        $state.result = $item
        $filmButton.Enabled = [bool]$item.path
        $resultButton.Enabled = [bool]$folder
        $skipFilm.Enabled = [bool]$item.path -and $item.phase -in 'Wartet','Film prüfen','Whisper analysiert','Deutsch vorbereiten','Ergebnis speichern','Unterbrochen','Übersprungen'
        $skipFilm.Text = if ($item.phase -eq 'Übersprungen') { 'Film wieder einreihen' } else { 'Diesen Film überspringen' }
        $draft.Enabled = [bool]$folder
        $save.Enabled = [bool]$folder
        Update-LibraryButtons
        $reviewHint.Text = if ($folder) {
            "$($item.drafts) deutsche Vorschläge · $($item.unclear) Stellen zum Gegenhören"
        } elseif ($item.error) { 'Dieser Film konnte nicht fertig bearbeitet werden. Der Hinweis steht in der Filmliste.' }
        elseif ($item.phase -eq 'Vorhandene deutsche Spur') { 'Für diesen Film liegt schon eine deutsche Spur vor.' }
        else { 'Oben einen fertigen Film auswählen.' }
        if ($key -ceq $state.key) { return }
        $state.key = $key
        $state.dirty = $false
        $state.review = @()
        $draft.Clear()
        if ($folder) {
            $state.review = @(Read-LibraryJson (Join-Path $folder 'review.json'))
            $edited = Join-Path $folder 'Bearbeitet.de.forced.srt'
            $template = Join-Path $folder 'Entwurf.de.forced.srt'
            $existing = @($edited, $template | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1)
            if ($existing.Count) { $draft.Text = [IO.File]::ReadAllText($existing[0]) -replace '\r?\n', "`r`n" }
        }
        $state.dirty = $false
        Show-ReviewRows
        Update-LibraryButtons
    }

    function Show-Activity {
        $log = "$($state.status).activity.log"
        $text = if ($state.status -and (Test-Path -LiteralPath $log -PathType Leaf)) {
            (Get-Content -LiteralPath $log -Encoding utf8 -Tail 100) -join "`r`n"
        } else { 'Nach dem Start erscheinen hier die Arbeitsschritte mit Uhrzeit.' }
        if ($history.Text -cne $text) {
            $history.Text = $text
            $history.SelectionStart = $history.TextLength
            $history.ScrollToCaret()
        }
    }

    function Show-QueueSnapshot([switch]$Force) {
        if (!$state.status -or !(Test-Path -LiteralPath $state.status)) { return }
        $modified = (Get-Item -LiteralPath $state.status).LastWriteTimeUtc
        if (!$Force -and $modified -eq $state.modified) { return }
        $snapshot = Read-LibraryJson $state.status
        $ledger = Read-LibraryJson $ledgerPath
        $state.modified = $modified
        $selectedPath = $state.result.path
        $first = $queue.FirstDisplayedScrollingRowIndex
        $state.updating = $true
        try {
            $queue.Rows.Clear()
            $selectedIndex = -1
            foreach ($item in $snapshot.items) {
                $latest = if ($ledger -and $item.path) { $ledger[$item.path.ToLowerInvariant()] }
                if ($item.phase -eq 'Zur Prüfung' -and $latest.phase -eq 'Eingespielt' -and $latest.folder -eq $item.folder) {
                    $item.phase = 'Eingespielt'
                }
                if ($queueFilter.SelectedIndex -eq 1 -and $item.phase -ne 'Zur Prüfung') { continue }
                if ($queueFilter.SelectedIndex -eq 2 -and $item.phase -ne 'Prüfung nötig') { continue }
                if ($queueFilter.SelectedIndex -eq 3 -and $item.phase -notin 'Wartet','Film prüfen','Whisper analysiert','Deutsch vorbereiten','Ergebnis speichern','Unterbrochen') { continue }
                $index = $queue.Rows.Add([object[]]@([IO.Path]::GetFileNameWithoutExtension($item.path), $phaseLabels[$item.phase], $item.percent,
                    $item.lines, $item.unclear, $item.error))
                $queue.Rows[$index].Tag = $item
                if ($item.path -eq $selectedPath) { $selectedIndex = $index }
            }
            if ($selectedIndex -lt 0 -and !$selectedPath) {
                $current = $queue.Rows | Where-Object { $_.Tag.phase -in 'Whisper analysiert','Deutsch vorbereiten','Unterbrochen','Ergebnis speichern' } |
                    Select-Object -First 1
                if ($current) { $selectedIndex = $current.Index }
            }
            if ($selectedIndex -ge 0) { $queue.CurrentCell = $queue.Rows[$selectedIndex].Cells[0] }
            if ($first -ge 0 -and $first -lt $queue.RowCount) { $queue.FirstDisplayedScrollingRowIndex = $first }
        } finally { $state.updating = $false }
        Select-Review
        $complete = @($snapshot.items | Where-Object phase -in 'Zur Prüfung','Vorhandene deutsche Spur','Eingespielt','Prüfung nötig','Keine Vorschläge','Übersprungen').Count
        $active = @($snapshot.items | Where-Object phase -in 'Whisper analysiert','Deutsch vorbereiten','Film prüfen','Ergebnis speichern' | Select-Object -First 1)
        $total = @($snapshot.items).Count
        $reviewCount = @($snapshot.items | Where-Object phase -eq 'Zur Prüfung').Count
        $nextReview.Visible = $reviewCount -gt 0
        $skipCount = @($snapshot.items | Where-Object phase -eq 'Vorhandene deutsche Spur').Count
        $intentional = @($snapshot.items | Where-Object phase -eq 'Übersprungen').Count
        $errorCount = @($snapshot.items | Where-Object error).Count
        if ($total) { $progress.Value = [math]::Min(100, [int](100 * $complete / $total + ($active.percent | Measure-Object -Sum).Sum / $total)) }
        $start.Text = if ($snapshot.stopped -and !$snapshot.running) { 'Untertitel weiter vorbereiten' } else { 'Untertitel vorbereiten' }
        $state.resume = [bool]$snapshot.stopped
        $status.Text = if ($snapshot.stopped) { 'Angehalten' }
            elseif ($active.Count) { $phaseLabels[$active[0].phase] }
            elseif ($snapshot.running) { 'Lokale Werkzeuge starten…' }
            elseif ($snapshot.error -and !$complete) { 'Vorbereitung konnte nicht abgeschlossen werden' }
            elseif ($reviewCount) { 'Filme zur Prüfung bereit' }
            else { 'Lauf abgeschlossen' }
        $detail.Text = if ($snapshot.stopped) { "$complete von $total Filmen bearbeitet. Beim nächsten Start geht es mit den gespeicherten Abschnitten weiter." }
            elseif ($active.Count) { "$([IO.Path]::GetFileNameWithoutExtension($active[0].path)) · $($active[0].percent) % · $complete von $total Filmen bearbeitet" }
            elseif ($snapshot.running) { "$total Filme in der Warteschlange. Die Arbeitsschritte erscheinen unten im Verlauf." }
            elseif ($snapshot.error -and !$complete) { $snapshot.error }
            else { "$reviewCount zur Prüfung · $skipCount mit vorhandener Spur · $intentional übersprungen · $errorCount mit Fehlern" }
        Show-Activity
        Show-DriveTotals
    }

    function Start-LibraryAnalysis($selection) {
        if (Get-LibraryQueueOwner) { throw 'Es läuft bereits eine Vorbereitung. Du kannst im Fenster weiter zuschauen.' }
        if ($state.dirty) { Save-CurrentDraft }
        $driveName = [string]$drive.SelectedItem
        $prefix = if ($null -eq $selection) { 'drive' } else { 'selection' }
        $state.status = Join-Path $monitorFolder "$prefix-$($driveName.Substring(0,1)).json"
        $state.modified = $null
        $state.resume = $false
        $queueFilter.SelectedIndex = 0
        foreach ($path in @($state.status, "$($state.status).stop")) {
            if (Test-Path -LiteralPath $path) { [IO.File]::Delete($path) }
        }
        $status.Text = 'Filmordner durchsuchen…'
        $detail.Text = 'Ich sammle die Filme auf dem gewählten Laufwerk.'
        $progress.Value = 0
        if ($null -eq $selection) {
            Start-LibraryWorker drive @($driveName, $state.status)
        } else {
            $selectionFile = "$($state.status).queue.json"
            ConvertTo-Json -InputObject @($selection) -Compress | Set-Content -LiteralPath $selectionFile -Encoding utf8
            Start-LibraryWorker analyze @($selectionFile, $state.status)
        }
    }

    function Choose-Inventory($inventory) {
        if (!$inventory.Count) { $status.Text = 'Keine Filmdateien gefunden.'; return }
        $choose = [Windows.Forms.Form]::new()
        $choose.Text = 'Filme aus den Jellyfin-Ordnern auswählen'
        $choose.ClientSize = [Drawing.Size]::new(680, 480)
        $choose.StartPosition = 'CenterParent'
        $list = [Windows.Forms.CheckedListBox]::new()
        $list.SetBounds(14, 14, 652, 410)
        $list.CheckOnClick = $true
        foreach ($entry in $inventory) { [void]$list.Items.Add([IO.Path]::GetFileNameWithoutExtension($entry.path)) }
        $choose.Controls.Add($list)
        $ok = [Windows.Forms.Button]::new()
        $ok.Text = 'Auswahl analysieren'
        $ok.SetBounds(476, 432, 190, 34)
        $ok.DialogResult = 'OK'
        $choose.Controls.Add($ok)
        $choose.AcceptButton = $ok
        try {
            if ($choose.ShowDialog($dialog) -eq 'OK' -and $list.CheckedIndices.Count) {
                Start-LibraryAnalysis @($list.CheckedIndices | ForEach-Object { $inventory[$_] })
            }
        } finally { $choose.Dispose() }
    }

    function Save-CurrentDraft {
        if ($state.result.folder) {
            [IO.File]::WriteAllText((Join-Path $state.result.folder 'Bearbeitet.de.forced.srt'), $draft.Text)
            $state.dirty = $false
        }
    }

    $draft.Add_TextChanged({
        if ($draft.Enabled) { $state.dirty = $true }
        Update-LibraryButtons
    })
    $queue.Add_SelectionChanged({
        if ($state.updating) { return }
        try {
            if ($state.dirty) { Save-CurrentDraft }
            Select-Review
        } catch { $status.Text = $_.Exception.Message }
    })
    $filter.Add_SelectedIndexChanged({ Show-ReviewRows })
    $queueFilter.Add_SelectedIndexChanged({
        if ($state.dirty) { Save-CurrentDraft }
        Show-QueueSnapshot -Force
    })
    $nextReview.Add_Click({
        $currentPath = $state.result.path
        $queueFilter.SelectedIndex = 1
        $rows = @($queue.Rows)
        if (!$rows.Count) { return }
        $current = ($rows | Where-Object { $_.Tag.path -eq $currentPath } | Select-Object -First 1)
        $index = if ($current) { ($current.Index + 1) % $rows.Count } else { 0 }
        $queue.CurrentCell = $rows[$index].Cells[0]
        $tabs.SelectedTab = $reviewTab
    })
    $skipFilm.Add_Click({
        try {
            $item = $state.result
            if (!$item.path) { return }
            $include = $item.phase -eq 'Übersprungen'
            $verb = if ($include) { 'include' } else { 'skip' }
            & $node $scriptFile $verb $item.path
            if ($LASTEXITCODE -ne 0) { throw 'Die Änderung für diesen Film konnte nicht gespeichert werden.' }
            $item.phase = if ($include) { 'Wartet' } else { 'Übersprungen' }
            $queue.CurrentRow.Cells[1].Value = $phaseLabels[$item.phase]
            Select-Review
            $detail.Text = if ($include) { 'Der Film ist beim nächsten Start wieder dabei.' }
                else { 'Der Film wird ab dem nächsten Abschnitt ausgelassen. Die Auswahl bleibt für diese Filmdatei gespeichert.' }
        } catch { $detail.Text = $_.Exception.Message }
    })
    $start.Add_Click({
        try {
            $selection = if ($state.resume -and [IO.Path]::GetFileName($state.status) -like 'selection-*') {
                @(Read-LibraryJson "$($state.status).queue.json")
            }
            Start-LibraryAnalysis $selection
        } catch { $status.Text = $_.Exception.Message }
    })
    $workbench.Add_Click({
        try {
            $info = [Diagnostics.ProcessStartInfo]::new((Join-Path $PSHOME 'pwsh.exe'))
            $info.UseShellExecute = $false
            $info.CreateNoWindow = $true
            $info.RedirectStandardOutput = $true
            $info.RedirectStandardError = $true
            foreach ($arg in @('-NoProfile','-STA','-File',(Join-Path $PSScriptRoot 'whisper-monitor.ps1'),'-Ausschnitt')) { $info.ArgumentList.Add($arg) }
            $state.mode = 'excerpt'
            $state.worker = [Diagnostics.Process]::Start($info)
            $state.stdout = $state.worker.StandardOutput.ReadToEndAsync()
            $state.stderr = $state.worker.StandardError.ReadToEndAsync()
            $start.Enabled = $pick.Enabled = $drive.Enabled = $publish.Enabled = $workbench.Enabled = $false
            $status.Text = 'Einzelner Ausschnitt geöffnet'
            $detail.Text = 'Schließe das Ausschnittfenster, um hier weiterzuarbeiten.'
        } catch { $detail.Text = $_.Exception.Message }
    })
    $pick.Add_Click({
        try { $status.Text = 'Filmordner lesen…'; Start-LibraryWorker inventory @([string]$drive.SelectedItem) }
        catch { $status.Text = $_.Exception.Message }
    })
    $stop.Add_Click({
        [IO.File]::WriteAllText("$($state.status).stop", '')
        $stop.Enabled = $false
        $status.Text = 'Anhalten angefordert'
        $detail.Text = 'Fertige Abschnitte bleiben gespeichert. Eine laufende Übersetzung wird noch abgeschlossen.'
    })
    $filmButton.Add_Click({ try { Invoke-Item -LiteralPath $state.result.path } catch { $status.Text = $_.Exception.Message } })
    $resultButton.Add_Click({ Invoke-Item -LiteralPath $state.result.folder })
    $save.Add_Click({ try { Save-CurrentDraft; $status.Text = 'Entwurf gespeichert.' } catch { $status.Text = $_.Exception.Message } })
    $export.Add_Click({
        $saveDialog = [Windows.Forms.SaveFileDialog]::new()
        $saveDialog.Filter = 'Laufwerksübersicht als CSV|*.csv|Filmprotokoll als CSV|*.csv'
        $saveDialog.FileName = 'Jellyfin-Untertitel-Statistik.csv'
        try {
            if ($saveDialog.ShowDialog($dialog) -eq 'OK') {
                if ($saveDialog.FilterIndex -eq 1) {
                    Get-DriveTotals | Export-Csv -LiteralPath $saveDialog.FileName -UseCulture -Encoding utf8BOM -NoTypeInformation
                } else {
                    $ledger = Read-LibraryJson $ledgerPath
                    $ledger.Values | Sort-Object path | ForEach-Object {
                        [pscustomobject][ordered]@{
                            Laufwerk = [IO.Path]::GetPathRoot($_.path)
                            Film = [IO.Path]::GetFileNameWithoutExtension($_.path)
                            Filmdatei = $_.path
                            Status = $_.phase
                            Transkribiert = $_.transcribed
                            Zeilen = $_.lines
                            'Vorschläge' = $_.drafts
                            Unklar = $_.unclear
                            Fehler = $_.error
                            StandUTC = $_.updatedUtc
                            Ergebnisordner = $_.folder
                        }
                    } | Export-Csv -LiteralPath $saveDialog.FileName -UseCulture -Encoding utf8BOM -NoTypeInformation
                }
                $status.Text = 'Statistik exportiert.'
            }
        } catch { $status.Text = $_.Exception.Message }
        finally { $saveDialog.Dispose() }
    })
    $publish.Add_Click({
        try {
            if (!$draft.Text.Trim()) { throw 'Für diesen Film fehlt ein deutscher Untertiteltext.' }
            $answer = [Windows.Forms.MessageBox]::Show($dialog, 'Diese geprüften Untertitel neben dem ausgewählten Film ablegen?', 'Untertitel einspielen', 'OKCancel', 'Question')
            if ($answer -ne 'OK') { return }
            Save-CurrentDraft
            [IO.File]::WriteAllText((Join-Path $state.result.folder 'Freigabe.de.forced.srt'), $draft.Text)
            $status.Text = 'Untertitel validieren und einspielen…'
            Start-LibraryWorker publish @($state.result.folder)
        } catch { $status.Text = $_.Exception.Message }
    })

    function Show-SelectedDrive {
        if ($state.worker -or !$drive.SelectedItem) { return }
        if ($state.dirty) { Save-CurrentDraft }
        $letter = ([string]$drive.SelectedItem).Substring(0,1)
        $snapshots = @(Get-ChildItem -LiteralPath $monitorFolder -File -Filter "*-$letter.json" | Sort-Object LastWriteTimeUtc -Descending)
        $state.status = if ($snapshots.Count) { $snapshots[0].FullName } else { '' }
        if ($state.status) { Show-QueueSnapshot -Force }
        else {
            $queue.Rows.Clear(); Select-Review; $progress.Value = 0; $status.Text = 'Bereit'
            $detail.Text = 'Untertitel für das gesamte Laufwerk oder einzelne Filme vorbereiten.'
            $start.Text = 'Untertitel vorbereiten'
            $nextReview.Visible = $false
            $state.resume = $false
            Show-Activity
        }
    }
    $drive.Add_SelectedIndexChanged({ try { Show-SelectedDrive } catch { $status.Text = $_.Exception.Message } })

    $timer = [Windows.Forms.Timer]::new()
    $timer.Interval = 900
    $timer.Add_Tick({
        try {
            if (!$state.worker -or $state.mode -in 'drive','analyze') { Show-QueueSnapshot }
            Update-LibraryButtons
            if (!$state.worker -or !$state.worker.HasExited) { return }
            $code = $state.worker.ExitCode
            $output = $state.stdout.GetAwaiter().GetResult()
            $errors = $state.stderr.GetAwaiter().GetResult()
            $mode = $state.mode
            $state.worker.Dispose()
            $state.worker = $null
            $drive.Enabled = $true
            $workbench.Enabled = $true
            $start.Enabled = [bool]$drive.SelectedItem
            $pick.Enabled = $start.Enabled
            $stop.Enabled = $false
            Select-Review
            if ($state.closeAfterStop) { $dialog.Close(); return }
            if ($mode -eq 'excerpt' -and $code -eq 0) {
                $status.Text = 'Bereit'
                $detail.Text = 'Untertitel für das gesamte Laufwerk oder einzelne Filme vorbereiten.'
                Show-SelectedDrive
            } elseif ($mode -eq 'inventory' -and $code -eq 0) {
                $status.Text = 'Bereit'
                Choose-Inventory @($output | ConvertFrom-Json -AsHashtable)
            } elseif ($mode -eq 'publish' -and $code -eq 0) {
                $status.Text = 'Untertitel für Jellyfin freigegeben'
                $detail.Text = 'Beim nächsten Öffnen des Films steht die aktualisierte Spur zur Verfügung.'
                if ($queue.CurrentRow) { $queue.CurrentRow.Cells[1].Value = $phaseLabels['Eingespielt'] }
                Show-DriveTotals
            } elseif ($code -ne 0 -and (!$state.status -or !(Test-Path -LiteralPath $state.status) -or $mode -notin 'drive','analyze')) {
                $status.Text = 'Arbeitsschritt konnte nicht abgeschlossen werden'
                $detail.Text = (($errors -split '\r?\n' | Where-Object { $_ }) | Select-Object -Last 1)
            } else { Show-QueueSnapshot -Force }
        } catch { $status.Text = $_.Exception.Message }
    })

    $dialog.Add_FormClosing({
        if ($state.worker -and !$state.worker.HasExited) {
            $state.closeAfterStop = $true
            if ($state.mode -in 'drive','analyze') {
                [IO.File]::WriteAllText("$($state.status).stop", '')
                $status.Text = 'Speichert den Zwischenstand und schließt…'
            } else { $status.Text = 'Schließt nach dem aktuellen Arbeitsschritt…' }
            $_.Cancel = $true
            return
        }
        if ($state.dirty) { Save-CurrentDraft }
        $timer.Stop()
    })
    try {
        $rootLines = & $node $scriptFile drives
        if ($LASTEXITCODE -ne 0) { throw 'Die Jellyfin-Filmordner konnten nicht gelesen werden.' }
        $letters = @(($rootLines | ConvertFrom-Json) | ForEach-Object { $_.Substring(0, 2).ToUpperInvariant() } | Sort-Object -Unique)
        if ($letters.Count) {
            $drive.Items.AddRange([object[]]$letters)
            $default = $letters | Where-Object { $_ -ne $env:SystemDrive } | Select-Object -First 1
            if ($default) { $drive.SelectedItem = $default } else { $drive.SelectedIndex = 0 }
        } else { $status.Text = 'Keine lokalen Jellyfin-Filmlaufwerke gefunden.' }
        Show-DriveTotals
        Update-LibraryButtons
        if ($Verify) {
            if (!$letters.Count -or $stats.RowCount -ne $letters.Count -or !$start.Enabled) { throw 'Laufwerke oder Übersicht fehlen.' }
            if ($VerifyStatus) {
                $state.status = $VerifyStatus
                Show-QueueSnapshot -Force
                if ($queue.RowCount -lt 2 -or $progress.Value -ne 100) { throw 'Filmstatus fehlt.' }
                $queue.CurrentCell = $queue.Rows[1].Cells[0]
                Select-Review
                if (!$draft.Text.Trim() -or !$publish.Enabled -or $reviewGrid.RowCount -lt 1) { throw 'Prüfansicht fehlt.' }
            }
            return "Monitor-Prüfung mit $($letters.Count) Jellyfin-Laufwerken bestanden."
        }
        $timer.Start()
        [void]$dialog.ShowDialog($owner)
    } finally { $timer.Dispose(); $dialog.Dispose() }
}
