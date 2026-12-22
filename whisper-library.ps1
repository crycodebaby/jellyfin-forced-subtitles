#requires -Version 7.0
# Resolve the visible state from one snapshot. A saved running flag alone
# is never proof of activity. Review and failure counts are independent.
function Resolve-StudioState($snapshot, [bool]$preview, [bool]$interrupted,
    [bool]$problems, [int]$total, [int]$finished, [int]$reviews, [double]$ageSeconds) {
    if ($preview) { return 'preview' }
    if ($interrupted) { return 'interrupted' }
    if ($snapshot.running) {
        if ($ageSeconds -ge 300) { return 'stale' }
        if ($snapshot.stopRequested) { return 'stopping' }
        if ($snapshot.phase -eq 'Suche') { return 'scan' }
        if (!$snapshot.current.path -and $snapshot.phase -eq 'Vorbereitung') { return 'preflight' }
        return 'active'
    }
    if ($snapshot.stopped) { return 'paused' }
    if ($problems) { return 'failed' }
    if (!$total) { return 'empty' }
    if ($finished -lt $total) { return 'interrupted' }
    if ($reviews) { return 'review' }
    return 'done'
}

function Show-WhisperLibrary($owner, [switch]$Verify, [string]$VerifyStatus, [scriptblock]$VerifyActions) {
    $scriptFile = Join-Path $PSScriptRoot 'subtitle-queue.mjs'
    $node = (Get-Command node.exe -ErrorAction Stop).Source
    $monitorFolder = Join-Path $PSScriptRoot 'runs/monitor'
    $ledgerPath = Join-Path $PSScriptRoot 'runs/queue/library-ledger.json'
    $queueLock = Join-Path $PSScriptRoot 'runs/queue/queue.lock'
    $autoScript = Join-Path $PSScriptRoot 'auto.mjs'
    $autoStatus = Join-Path $PSScriptRoot 'runs/auto/status.json'
    $autoLock = Join-Path $PSScriptRoot 'runs/auto/auto.lock'
    $state = @{ auto = $true; worker = $null; mode = ''; status = ''; key = ''; result = $null; updating = $false; inventory = @(); dirty = $false }

    $dialog = [Windows.Forms.Form]::new()
    $dialog.Text = 'Jellyfin Forced Subtitles · Film-Untertitel'
    $dialog.ClientSize = [Drawing.Size]::new(1090, 792)
    $dialog.MinimumSize = [Drawing.Size]::new(1106, 710)
    $dialog.KeyPreview = $true
    $dialog.StartPosition = if ($owner) { 'CenterParent' } else { 'CenterScreen' }
    $dialog.AutoScaleMode = 'Dpi'
    $dialog.Font = [Drawing.Font]::new('Segoe UI', 10)
    $dialog.BackColor = [Drawing.ColorTranslator]::FromHtml('#10131F')
    $dialog.ForeColor = [Drawing.ColorTranslator]::FromHtml('#F0F6FC')
    $panelColor = [Drawing.ColorTranslator]::FromHtml('#191E2E')
    $accentColor = [Drawing.ColorTranslator]::FromHtml('#BAA9FF')
    $edgeColor = [Drawing.ColorTranslator]::FromHtml('#2A3044')
    $muted = [Drawing.ColorTranslator]::FromHtml('#ADB6CE')
    $disabledInk = [Drawing.ColorTranslator]::FromHtml('#8993AB')
    $amber = [Drawing.ColorTranslator]::FromHtml('#FFD28B')
    $warning = [Drawing.ColorTranslator]::FromHtml('#FF998F')
    $pickedColor = [Drawing.ColorTranslator]::FromHtml('#363257')
    $strong = [Drawing.Font]::new('Segoe UI Semibold', 10)
    $tips = [Windows.Forms.ToolTip]::new()
    $tips.AutoPopDelay = 12000

    function Add-LibraryControl($type, $text, $x, $y, $width, $height, $parent = $dialog) {
        $control = New-Object "System.Windows.Forms.$type"
        $control.Text = $text
        $control.Bounds = [Drawing.Rectangle]::new($x, $y, $width, $height)
        if ($type -in 'Button','TextBox','ComboBox') {
            $control.BackColor = $panelColor
            $control.ForeColor = $dialog.ForeColor
        }
        if ($type -eq 'Button') {
            $control.FlatStyle = 'Flat'
            $control.FlatAppearance.BorderSize = 0
            $control.FlatAppearance.MouseDownBackColor = $pickedColor
            $control.Cursor = [Windows.Forms.Cursors]::Hand
            # Disabled WinForms buttons otherwise use black text on our dark surface.
            $control.Add_Paint({
                if (!$this.Enabled) {
                    $_.Graphics.Clear($panelColor)
                    [Windows.Forms.TextRenderer]::DrawText($_.Graphics, $this.Text, $this.Font,
                        $this.ClientRectangle, $disabledInk,
                        [Windows.Forms.TextFormatFlags]'HorizontalCenter,VerticalCenter,EndEllipsis,SingleLine')
                }
            })
        }
        if ($type -eq 'ComboBox') { $control.FlatStyle = 'Flat' }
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
        $grid.RowTemplate.Height = 34
        $grid.RowTemplate.MinimumHeight = 28
        $grid.BorderStyle = 'None'
        $grid.CellBorderStyle = 'SingleHorizontal'
        $grid.GridColor = $edgeColor
        $grid.ColumnHeadersBorderStyle = 'None'
        $grid.ColumnHeadersHeightSizeMode = 'DisableResizing'
        $grid.ColumnHeadersHeight = 32
        $grid.DefaultCellStyle.Padding = [Windows.Forms.Padding]::new(6,2,4,2)
        $grid.ColumnHeadersDefaultCellStyle.Padding = $grid.DefaultCellStyle.Padding
        $grid.BackgroundColor = $panelColor
        $grid.DefaultCellStyle.BackColor = $panelColor
        $grid.DefaultCellStyle.ForeColor = $dialog.ForeColor
        $grid.DefaultCellStyle.SelectionBackColor = $pickedColor
        $grid.DefaultCellStyle.SelectionForeColor = $dialog.ForeColor
        $grid.EnableHeadersVisualStyles = $false
        $grid.ColumnHeadersDefaultCellStyle.BackColor = $edgeColor
        $grid.ColumnHeadersDefaultCellStyle.ForeColor = $muted
        $grid.ColumnHeadersDefaultCellStyle.SelectionBackColor = $edgeColor
        $grid.ColumnHeadersDefaultCellStyle.SelectionForeColor = $dialog.ForeColor
        $grid.ColumnHeadersDefaultCellStyle.Font = $strong
        foreach ($column in $columns) {
            $index = $grid.Columns.Add([string]$column[0], [string]$column[0])
            $grid.Columns[$index].FillWeight = $column[1]
            $grid.Columns[$index].SortMode = 'NotSortable'
        }
        $grid
    }

    $heading = Add-LibraryControl Label 'Automatik' 18 5 275 41
    $heading.Font = [Drawing.Font]::new('Segoe UI Semibold', 22)
    $intro = Add-LibraryControl Label 'Ordner wählen und starten. Erst nach deiner Freigabe wird eine Untertiteldatei neben dem Film gespeichert.' 21 49 1045 23
    $intro.ForeColor = $muted
    $counts = Add-LibraryControl Label '' 295 12 360 32
    $counts.TextAlign = 'MiddleRight'
    $counts.Anchor = 'Top,Left,Right'
    $counts.Font = $strong
    $counts.ForeColor = $accentColor
    $counts.AutoEllipsis = $true
    $changeMode = Add-LibraryControl Button 'Einzelne Jellyfin-Filme…' 669 11 210 32
    $changeMode.Anchor = 'Top,Right'
    $workbench = Add-LibraryControl Button 'Ausschnitt testen…' 893 11 177 32
    $workbench.Anchor = 'Top,Right'
    $source = Add-LibraryControl TextBox '' 20 86 372 30
    $source.ReadOnly = $true
    $source.BorderStyle = 'FixedSingle'
    $source.AccessibleName = 'Gewählter Filmordner'
    $source.Add_TextChanged({ $tips.SetToolTip($source, $source.Text) })
    $source.PlaceholderText = 'Laufwerk oder Filmordner wählen'
    $browse = Add-LibraryControl Button 'Ordner wählen…' 405 82 150 37
    $preview = Add-LibraryControl Button 'Nur Filme zählen' 566 82 165 37
    $autoStart = Add-LibraryControl Button 'Automatik starten' 742 82 195 37
    $autoStart.BackColor = $accentColor
    $autoStart.ForeColor = $dialog.BackColor
    $driveCaption = Add-LibraryControl Label 'Filmlaufwerk' 20 86 110 28
    $drive = Add-LibraryControl ComboBox '' 131 85 77 30
    $drive.DropDownStyle = 'DropDownList'
    $start = Add-LibraryControl Button 'Untertitel vorbereiten' 220 82 210 37
    $start.BackColor = $accentColor
    $start.ForeColor = $dialog.BackColor
    $pick = Add-LibraryControl Button 'Einzelne Filme auswählen…' 442 82 212 37
    $stop = Add-LibraryControl Button 'Anhalten' 948 82 122 37
    $stop.ForeColor = $amber
    $autoStart.Font = $start.Font = $strong
    $stop.Enabled = $false
    # Studio header. Labels remain native controls for screen readers.
    $hero = Add-LibraryControl Panel '' 20 57 1050 126
    $hero.Anchor = 'Top,Left,Right'
    $hero.BackColor = [Drawing.ColorTranslator]::FromHtml('#1B2034')
    $rightPanel = Add-LibraryControl Panel '' 667 0 383 126 $hero
    $rightPanel.Anchor = 'Top,Right'
    $rightPanel.BackColor = [Drawing.ColorTranslator]::FromHtml('#20253B')
    $small = [Drawing.Font]::new('Segoe UI Semibold',9)
    $big = [Drawing.Font]::new('Segoe UI Semibold',17)
    $lilac = [Drawing.ColorTranslator]::FromHtml('#C1B5FF')
    $sea = [Drawing.ColorTranslator]::FromHtml('#63E1C5')
    $badge = Add-LibraryControl Label 'BEREIT' 110 12 450 21 $hero
    $badge.Font = $small
    $badge.ForeColor = $lilac
    $badge.Anchor = 'Top,Left,Right'
    $filmPct = Add-LibraryControl Label '' 560 31 85 34 $hero
    $filmPct.Font = $big
    $filmPct.TextAlign = 'MiddleRight'
    $filmPct.Anchor = 'Top,Right'
    $status = Add-LibraryControl Label 'Bereit' 107 31 450 36 $hero
    $status.Font = $big
    $status.UseMnemonic=$false
    $status.AutoEllipsis = $true
    $status.Anchor = 'Top,Left,Right'
    $detail = Add-LibraryControl Label '' 110 71 536 24 $hero
    $detail.AutoEllipsis = $true
    $detail.UseMnemonic=$false
    $detail.Anchor = 'Top,Left,Right'
    $detail.ForeColor = $muted
    $filmTrack = Add-LibraryControl Panel '' 112 102 531 4 $hero
    $filmTrack.Anchor = 'Top,Left,Right'
    $filmTrack.BackColor = $edgeColor
    $filmFill = Add-LibraryControl Panel '' 0 0 0 4 $filmTrack
    $filmFill.BackColor = $lilac
    $filmTrack.AccessibleName = 'Fortschritt dieses Films'
    $caption = Add-LibraryControl Label 'BIBLIOTHEK' 19 12 198 21 $rightPanel
    $caption.Font = $small
    $caption.ForeColor = $muted
    $totalText = Add-LibraryControl Label 'Keine Filme geladen' 17 31 348 36 $rightPanel
    $totalText.Font = $big
    $totalText.AutoEllipsis = $true
    $counts.Parent = $rightPanel
    $counts.SetBounds(18,71,354,24)
    $counts.TextAlign = 'TopLeft'
    $counts.Font = $small
    $counts.Anchor = 'Top,Left'
    $progress = Add-LibraryControl Panel '' 21 102 341 4 $rightPanel
    $progress.BackColor = $edgeColor
    $progress.AccessibleName = 'Gesamtfortschritt'
    $progressFill = Add-LibraryControl Panel '' 0 0 0 4 $progress
    $progressFill.BackColor = $sea
    $actionLink = Add-LibraryControl Button 'Zum Film  →' 244 6 120 27 $rightPanel
    $actionLink.Font = $small
    $actionLink.ForeColor = $lilac
    $actionLink.BackColor = $rightPanel.BackColor
    $actionLink.Visible = $false
    $actionLink.Add_Click({
        if ($state.link -eq 'errors') { Toggle-FilmProblems; return }
        if (!$state.followPath) { return }
        try {
            if ($state.dirty) { Save-CurrentDraft }
            $search.Clear()
            $queueFilter.SelectedIndex = 0
            Refresh-QueueFilter
            foreach ($r in $queue.Rows) {
                if ($r.Tag.path -eq $state.followPath) {
                    $queue.CurrentCell = $r.Cells[0]
                    $queue.FirstDisplayedScrollingRowIndex = $r.Index
                    $queue.Focus() | Out-Null
                    break
                }
            }
        } catch { Show-StudioError $_.Exception.Message }
    })
    $signal = Add-LibraryControl Panel '' 14 21 82 82 $hero
    $signal.AccessibleName = 'Aktivität'
    $signal.BackColor = $hero.BackColor
    $buffering = [Windows.Forms.Control].GetProperty('DoubleBuffered',[Reflection.BindingFlags]'Instance,NonPublic')
    foreach ($surface in $signal,$dialog) { $buffering.SetValue($surface,$true) }
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $motion = [Windows.Forms.Timer]::new()
    $motion.Interval = 80
    $state.animate = [Windows.Forms.SystemInformation]::IsMenuAnimationEnabled -and ![Windows.Forms.SystemInformation]::HighContrast -and !$env:JFS_REDUCED_MOTION
    $state.frameStart = 0
    $state.visual = 'idle'
    $state.tone = $lilac
    $state.fraction = 0.0
    $state.goal = 0.0
    $state.from = 0.0
    $signal.Add_Paint({
        $g = $_.Graphics
        $g.SmoothingMode = 'AntiAlias'
        $g.ScaleTransform(($this.Width / 82.0),($this.Height / 82.0))
        $t = if ($state.animate) { ($clock.ElapsedMilliseconds - $state.frameStart) / 1000.0 } else { 2.0 }
        $tone = $state.tone
        $pen = [Drawing.Pen]::new($tone,3.8)
        $pen.StartCap = $pen.EndCap = 'Round'
        $wash = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(22,$tone))
        try {
            $g.FillEllipse($wash,3,3,76,76)
            switch ($state.visual) {
                { $_ -in 'failed','interrupted','stale' } {
                    $radius = [single](22 + 7*[math]::Max(0,1-$t/1.1))
                    $pen.Width = 2.5
                    $g.DrawEllipse($pen,[single](41-$radius),[single](41-$radius),2*$radius,2*$radius)
                    $pen.Width = 4
                    $g.DrawLine($pen,41,29,41,43)
                    $g.DrawLine($pen,41,52,41,53)
                    break
                }
                { $_ -in 'review','done' } {
                    $p = [Math]::Min(1.0,$t*2.7)
                    $g.DrawLine($pen,24,41,36,53)
                    $g.DrawLine($pen,36.0,53.0,(36+23*$p),(53-25*$p))
                    break
                }
                { $_ -in 'paused','stopping' } {
                    $pen.Width = 6
                    foreach ($x in 33,49) { $g.DrawLine($pen,$x,27,$x,55) }
                    break
                }
                default {
                    for ($i=-4; $i -le 4; $i++) {
                        $amp = if ($state.visual -in 'idle','empty','preview') { 0.32 + 0.12*[Math]::Sin(1.6*$t) }
                            else { 0.66 + 0.33*[Math]::Sin(5*$t+$i*1.6) }
                        $h = (2 + $amp * @(21,12,17,7,3)[[Math]::Abs($i)])
                        $x = 41+7*$i
                        $g.DrawLine($pen,[single]$x,[single](41-$h),[single]$x,[single](41+$h))
                    }
                }
            }
        } finally { $pen.Dispose(); $wash.Dispose() }
    })
    function Set-ProgressValue([double]$value) {
        $state.percent = [math]::Clamp([int][math]::Floor($value), 0, 100)
        $progress.AccessibleDescription = "$($state.percent) %"
        $progressFill.Width = [int]($progress.ClientSize.Width * [math]::Clamp($value,0.0,100.0) / 100)
    }
    function Set-StudioMode([string]$key,[string]$label,[string]$path='', [int]$pct=-1) {
        $tone = switch ($key) {
            'failed' { $warning }
            { $_ -in 'paused','interrupted','stopping','stale' } { $amber }
            { $_ -in 'done','review' } { $sea }
            default { $lilac }
        }
        $different = $path -ne $state.followPath
        if ($key -ne $state.visual -or $different) {
            $state.frameStart = $clock.ElapsedMilliseconds
            $state.visual = $key
            $motion.Interval=if ($key -in 'idle','empty','preview') { 160 } else { 80 }
            $state.tone = $tone
            $signal.Invalidate()
        }
        $badge.Text = $label
        $status.Width = $filmPct.Right-$status.Left-$(if ($pct -ge 0) { $filmPct.Width+4 } else { 0 })
        $signal.AccessibleDescription = $label
        $badge.ForeColor = $filmPct.ForeColor = $filmFill.BackColor = $tone
        $state.followPath = $path
        $filmPct.Text = if ($pct -ge 0) { "$pct %" } else { '' }
        $filmTrack.Visible = $pct -ge 0
        $filmTrack.AccessibleDescription = $filmPct.Text
        $fraction = [math]::Clamp($pct/100.0,0.0,1.0)
        if ($different -or !$state.animate -or $fraction -lt $state.goal) { $state.fraction = $fraction }
        if ($state.goal -ne $fraction -or $different) {
            $state.from = $state.fraction
            $state.goal = $fraction
            $state.changedAt = $clock.ElapsedMilliseconds
        }
        $filmFill.Width = [int]($filmTrack.Width*$state.fraction)
        $state.link = if ($path) { 'film' } elseif ($state.filmErrors) { 'errors' } else { '' }
        $actionLink.Visible = [bool]$state.link
        $actionLink.Text = if ($path) { 'Zum Film  →' } else { 'Fehler öffnen' }
        $actionLink.AccessibleName = $actionLink.Text
        Show-StudioSteps
    }
    $filmTrack.Add_SizeChanged({ $filmFill.Width = [int]($filmTrack.Width*$state.fraction) })
    $motion.Add_Tick({
        if (!$dialog.Visible -or $dialog.WindowState -eq 'Minimized' -or !$state.animate) { return }
        if ($state.fraction -ne $state.goal) {
            $p = [math]::Min(1.0,($clock.ElapsedMilliseconds-$state.changedAt)/420.0)
            $state.fraction = $state.goal-($state.goal-$state.from)*[math]::Pow(1-$p,3)
            $filmFill.Width = [int]($filmTrack.Width*$state.fraction)
        }
        if ($state.visual -in 'idle','scan','active','preflight','empty','preview' -or
            ($clock.ElapsedMilliseconds-$state.frameStart) -lt 1200) { $signal.Invalidate() }
    })

    $queueFilter = Add-LibraryControl ComboBox '' 20 228 222 29
    $queueFilter.DropDownStyle = 'DropDownList'
    $queueFilter.Items.AddRange(@('Alle Filme', 'Bereit zur Prüfung', 'Probleme', 'Läuft oder wartet'))
    $queueFilter.SelectedIndex = 0
    $nextReview = Add-LibraryControl Button 'Nächsten Entwurf prüfen' 827 224 243 34
    $nextReview.Anchor = 'Top,Right'
    $nextReview.Visible = $false
    $searchLabel = Add-LibraryControl Label 'Suche' 252 228 56 26
    $searchLabel.ForeColor = $muted
    $searchLabel.TextAlign = 'MiddleLeft'
    $search = Add-LibraryControl TextBox '' 308 228 247 29
    $search.BorderStyle = 'FixedSingle'
    $search.PlaceholderText = 'Filmtitel suchen    Strg+F'
    $search.AccessibleName = 'Filmtitel suchen'
    $tips.SetToolTip($search, 'Strg+F aktiviert die Suche. Esc löscht den Suchbegriff.')
    $search.Anchor = 'Top,Left,Right'
    $skipFilm = Add-LibraryControl Button 'Diesen Film überspringen' 567 224 248 34
    $skipFilm.Enabled = $false
    $restore = Add-LibraryControl Button 'Letzten Lauf anzeigen' 567 224 248 34
    $skipFilm.Anchor = $restore.Anchor = 'Top,Right'
    $nextReview.BackColor = $accentColor
    $nextReview.ForeColor = $dialog.BackColor
    $nextReview.Font = $strong
    $queue = Add-LibraryGrid 20 265 1050 198 @(
        @('Film', 190), @('Status', 130), @('%', 40), @('Zeilen', 50), @('Unklar', 50), @('Hinweis', 143)
    )
    $queue.Anchor = 'Top,Left,Right'
    $queue.MultiSelect = $false
    $emptyQueue = Add-LibraryControl Label 'Hier erscheinen die gefundenen Filme.' 2 38 1022 130 $queue
    $emptyQueue.ForeColor = $muted
    $emptyQueue.BackColor = $panelColor
    $emptyQueue.TextAlign = 'MiddleCenter'
    $emptyQueue.Anchor = 'Top,Left,Right'
    $nav = @()
    $pages = @()
    foreach ($name in 'Film prüfen','Untertitel bearbeiten','Verlauf','Laufwerksübersicht') {
        $button = Add-LibraryControl Button $name (20 + 192 * $nav.Count) 476 187 34
        $button.Tag = $nav.Count
        $button.Add_Click({ Show-LibraryTab $this.Tag })
        $nav += $button
        $page = Add-LibraryControl Panel '' 20 514 1050 217
        $page.Anchor = 'Top,Bottom,Left,Right'
        $page.Visible = $false
        $pages += $page
    }
    $reviewTab, $draftTab, $historyTab, $statsTab = $pages
    $state.checkedRows = @{}
    $state.pending = 0
    function Show-LibraryTab([int]$index) {
        $state.tab = $index
        for ($i = 0; $i -lt $nav.Count; $i++) {
            $pages[$i].Visible = $i -eq $index
            $nav[$i].BackColor = if ($i -eq $index) { $pickedColor } else { $panelColor }
            $nav[$i].ForeColor = if ($i -eq $index) { $accentColor } else { $muted }
        }
        if ($state.layoutReady) { Resize-Studio }
        if ($index -eq 3) { Show-DriveTotals }
        if ($index -eq 0 -and $state.reviewChanged) { Show-ReviewRows }
    }
    Show-LibraryTab 0
    $reload = Add-LibraryControl Button 'Entwurf neu laden' 868 476 202 34
    $reload.Anchor = 'Top,Right'
    $reload.Enabled = $false
    $tips.SetToolTip($reload, 'Gespeicherte Arbeitskopie oder ursprünglichen Entwurf erneut lesen.')
    $reviewHint = Add-LibraryControl Label 'Oben einen fertigen Film auswählen.' 9 10 420 26 $reviewTab
    $reviewHint.Anchor = 'Top,Left,Right'
    $reviewHint.AutoEllipsis = $true
    $pendingLabel = Add-LibraryControl Label '' 435 9 133 26 $reviewTab
    $pendingLabel.Anchor = 'Top,Right'
    $pendingLabel.TextAlign = 'MiddleRight'
    $pendingLabel.Font = $strong
    $checkRow = Add-LibraryControl Button 'Geprüft  ·  Strg+Enter' 580 3 202 33 $reviewTab
    $checkRow.Anchor = 'Top,Right'
    $checkRow.Enabled = $false
    $tips.SetToolTip($checkRow, 'Aussage, Anrede und Zeit abgleichen. Auch das Auslassen einer Zeile bewusst bestätigen.')
    $filter = Add-LibraryControl ComboBox '' 795 6 250 29 $reviewTab
    $filter.DropDownStyle = 'DropDownList'
    $filter.Anchor = 'Top,Right'
    $filter.Items.AddRange(@('Prüfliste inkl. Musik', 'Nur unklare Stellen', 'Alle erkannten Zeilen', 'Nur Musik / Gesang', 'Lesedauer prüfen'))
    [void]$filter.Items.Add('Noch zu prüfen')
    $filter.SelectedIndex = 0
    $reviewGrid = Add-LibraryGrid 0 40 1050 177 @(
        @('Zeit', 81), @('Befund', 112), @('Original', 145), @('Im Entwurf', 172), @('Prüfung', 66)
    ) $reviewTab
    $reviewGrid.Anchor = 'Top,Bottom,Left,Right'
    $reviewGrid.MultiSelect = $false
    $reviewGrid.DefaultCellStyle.WrapMode = 'True'
    $reviewGrid.AutoSizeRowsMode = 'DisplayedCells'
    $draft = Add-LibraryControl TextBox '' 0 6 1050 211 $draftTab
    $draft.BorderStyle = 'None'
    $draft.AccessibleName = 'Deutscher SRT-Entwurf'
    $tips.SetToolTip($draft, 'Esc führt zurück zur Prüfliste. Geänderte Untertitel dort erneut prüfen.')
    $draft.Anchor = 'Top,Bottom,Left,Right'
    $draft.Multiline = $true
    $draft.ScrollBars = 'Both'
    $draft.Font = [Drawing.Font]::new('Consolas', 11)
    $history = Add-LibraryControl TextBox '' 0 6 1050 211 $historyTab
    $history.BorderStyle = 'None'
    $history.Anchor = 'Top,Bottom,Left,Right'
    $history.Multiline = $true
    $history.ReadOnly = $true
    $history.ScrollBars = 'Vertical'
    $history.Text = 'Nach dem Start erscheinen hier die Arbeitsschritte mit Uhrzeit.'
    $statsHint = Add-LibraryControl Label 'Gezählt werden Filme, die der Monitor bearbeitet oder übersprungen hat.' 9 10 750 27 $statsTab
    $statsHint.Anchor = 'Top,Left,Right'
    $export = Add-LibraryControl Button 'Statistik exportieren…' 811 6 219 33 $statsTab
    $export.Anchor = 'Top,Right'
    $stats = Add-LibraryGrid 0 44 1050 173 @(
        @('Laufwerk', 68), @('Erfasst', 65), @('Transkribiert', 101), @('Zeilen', 65), @('Vorschläge', 85), @('Unklar', 65), @('Fehler', 64), @('Eingespielt', 90)
    ) $statsTab
    $stats.Anchor = 'Top,Bottom,Left,Right'
    $filmButton = Add-LibraryControl Button 'Film öffnen' 20 743 124 35
    $resultButton = Add-LibraryControl Button 'Ergebnisordner' 154 743 150 35
    $editHint = Add-LibraryControl Label '' 313 743 293 35
    $editHint.AutoEllipsis = $true
    $editHint.ForeColor = $muted
    $editHint.TextAlign = 'MiddleCenter'
    $editHint.Anchor = 'Bottom,Left,Right'
    $save = Add-LibraryControl Button 'Entwurf speichern' 615 743 185 35
    $publish = Add-LibraryControl Button 'Für Jellyfin freigeben…' 810 743 260 35
    $publish.Font = $strong
    $tips.SetToolTip($save, 'Strg+S speichert eine eigene Arbeitskopie im Ergebnisordner.')
    $tips.SetToolTip($reviewGrid, 'Doppelklick auf einen Vorschlag öffnet die passende Zeitmarke im Entwurf.')
    $publish.BackColor = $accentColor
    $publish.ForeColor = $dialog.BackColor
    foreach ($button in $filmButton,$resultButton) { $button.Anchor = 'Bottom,Left' }
    foreach ($button in $save,$publish) { $button.Anchor = 'Bottom,Right' }
    $draft.Enabled = $false
    $filmButton.Enabled = $false
    $resultButton.Enabled = $false
    $save.Enabled = $false
    $publish.Enabled = $false
    # Keep actions and editor visible at laptop size. Extra height is shared
    # by the film list and the editor instead of leaving empty margins.
    $dialog.SuspendLayout()
    $dialog.Text = 'Smairys   ·   Whisper Studio'
    $brand = Add-LibraryControl Label '◩' 20 12 32 32
    $brand.Font = [Drawing.Font]::new('Segoe UI Symbol',16)
    $brand.ForeColor = $lilac
    $heading.SetBounds(54,10,208,37)
    $heading.Font = [Drawing.Font]::new('Segoe UI Semibold',16)
    $heading.Text = 'Whisper Studio'
    $intro.SetBounds(262,18,390,24)
    $intro.Font = $small
    $intro.Text = 'SMAIRYS    /    UNTERTITEL'
    $changeMode.SetBounds(704,10,180,35)
    $workbench.SetBounds(894,10,176,35)
    $workbench.Text='Ausschnitt testen'
    $queueFilter.SetBounds(20,250,195,27)
    $searchLabel.Visible=$true
    $searchLabel.SetBounds(230,250,58,27)
    $search.SetBounds(288,250,263,27)
    $source.SetBounds(20,202,372,28)
    $source.Anchor='Top,Left,Right'
    $source.BackColor=$panelColor
    foreach ($b in $browse,$preview,$autoStart,$stop) { $b.Anchor='Top,Right'; $b.Top=196 }
    $browse.Text='Ordner wählen'
    $preview.Text='Filme zählen'
    $drive.Top=$driveCaption.Top=201
    $start.Top=$pick.Top=196
    $restore.Top=$skipFilm.Top=$nextReview.Top=246
    $nextReview.Text='Nächster Entwurf   →'
    $nextReview.BackColor=$pickedColor
    $nextReview.ForeColor=$lilac
    $restore.Text='Letzten Lauf laden'
    $queue.SetBounds(20,291,1050,190)
    $queue.Columns[0].FillWeight=205
    $queue.Columns[1].DefaultCellStyle.Font=$small
    $queue.Columns[5].DefaultCellStyle.ForeColor=$muted
    $queue.Columns[5].HeaderText='Entwurf / Hinweis'
    $queue.Columns[1].DefaultCellStyle.Padding=[Windows.Forms.Padding]::new(14,1,1,1)
    foreach ($grid in $queue,$stats,$reviewGrid) { $buffering.SetValue($grid,$true) }
    $queue.Columns[1].FillWeight=118
    $queue.Columns[2].HeaderText='Film %'
    $queue.Columns[2].FillWeight=50
    foreach ($col in 2,3,4) { $queue.Columns[$col].DefaultCellStyle.Alignment='MiddleRight'; $queue.Columns[$col].HeaderCell.Style.Alignment='MiddleRight' }
    $queue.Columns[5].FillWeight=125
    $queue.Add_CellPainting({
        if ($_.ColumnIndex -ne 1 -or $_.RowIndex -lt 0) { return }
        $_.Paint($_.CellBounds,[Windows.Forms.DataGridViewPaintParts]::All)
        $color = $_.CellStyle.ForeColor
        $brush=[Drawing.SolidBrush]::new($color)
        try {
            $bounds=$_.CellBounds
            $_.Graphics.FillEllipse($brush,($bounds.X+4),[int]($bounds.Y+$bounds.Height/2-3),6,6)
        } finally { $brush.Dispose() }
        $_.Handled=$true
    })
    $queue.Add_CellFormatting({
        if ($_.RowIndex -lt 0 -or $_.ColumnIndex -notin 2,3,4) { return }
        if ($null -eq $_.Value -or $_.Value -eq 0) { $_.Value='–'; $_.FormattingApplied=$true }
        elseif ($_.ColumnIndex -eq 2) { $_.Value="$($_.Value) %"; $_.FormattingApplied=$true }
    })
    $nav[0].Text='Prüfliste'
    $nav[1].Text='Untertitel'
    $nav[3].Text='Statistik'
    $publish.Text='Untertitel freigeben …'
    $reviewHint.ForeColor=$muted
    # During work, display the stage instead of disabled start controls.
    $timeline = Add-LibraryControl Panel '' 405 196 532 37
    $timeline.Anchor='Top,Right'
    $timeline.Visible=$false
    $stageText = @('Suche','Tonspur','Sprache','Deutsch','Prüfen','Sichern')
    $segments = foreach ($i in 0..5) {
        $segment = Add-LibraryControl Label $stageText[$i] ($i*89) 0 84 36 $timeline
        $segment.Font=$small
        $segment.TextAlign='MiddleCenter'
        $segment
    }
    function Show-StudioSteps {
        $running = $state.auto -and $state.visual -in 'scan','active','preflight','stopping','stale' -and ($state.liveOwner -or $state.worker)
        $timeline.Visible=$running
        foreach ($b in $browse,$preview,$autoStart) { $b.Visible=$state.auto -and !$running }
        $restore.Visible=$state.auto -and !$running -and $restore.Enabled
        if (!$running) { return }
        $phase = [string]$state.lastFilm.phase
        $index = switch ($phase) {
            'Film prüfen' { 1 }
            'Whisper analysiert' { 2 }
            'Deutsch vorbereiten' { 3 }
            'Spracherkennung gegenprüfen' { if ($state.lastFilm.percent -ge 99) {4} else {2} }
            'Bedeutung prüfen' { 4 }
            'Ergebnis speichern' { 5 }
            default { if ($state.visual -eq 'scan') {0} else {-1} }
        }
        foreach ($i in 0..5) {
            $segments[$i].BackColor = if ($i -eq $index) { $pickedColor } else { $dialog.BackColor }
            $segments[$i].ForeColor = if ($i -eq $index) { $state.tone } elseif ($i -lt $index) { $sea } else { $disabledInk }
            $segments[$i].Text=if ($i -lt $index) { '✓  '+$stageText[$i] } else { $stageText[$i] }
        }
    }
    $updated = Add-LibraryControl Label '' 567 247 248 32
    $updated.Anchor='Top,Right'
    $updated.TextAlign='MiddleRight'
    $updated.ForeColor=$muted
    $updated.Font=$small
    $updated.Visible=$false
    $updated.UseMnemonic=$false
    $tips.SetToolTip($updated,'Zeitpunkt des letzten gespeicherten Fortschritts auf diesem PC.')
    $source.TabStop=$false
    $tips.SetToolTip($signal,'Zeigt den Arbeitszustand. Die Welle ist keine Messung des Filmtons.')
    $tips.SetToolTip($progress,'Gesamter Auftrag einschließlich übersprungener Filme.')
    $tips.SetToolTip($filmTrack,'Fortschritt innerhalb des aktuellen Films.')
    $tips.SetToolTip($stop,'Nach dem aktuellen Arbeitsschritt anhalten. Gespeicherte Abschnitte bleiben erhalten.')
    $tips.SetToolTip($autoStart,'Fertige Ergebnisse bleiben erhalten. Vorhandene Zwischenschritte werden genutzt.')
    $tips.SetToolTip($actionLink,'Zum aktuellen Film springen oder gemeldete Probleme anzeigen.')
    $nextReview.Text='Zur nächsten Prüfung   →'
    $brand.Text=''
    $brand.Add_Paint({
        $g=$_.Graphics
        $g.SmoothingMode='AntiAlias'
        $g.ScaleTransform(($this.Width/32.0),($this.Height/32.0))
        $pen=[Drawing.Pen]::new($lilac,3.8)
        $pen.StartCap=$pen.EndCap='Round'
        try {
            for($i=0;$i -lt 5;$i++) {
                $h=@(5,10,7,12,4)[$i]
                if ($i -ge 3) { $pen.Color=$sea }
                $g.DrawLine($pen,(3+6*$i),(16-$h),(3+6*$i),(16+$h))
            }
        } finally { $pen.Dispose() }
    })
    $queue.Add_CellDoubleClick({
        if ($_.RowIndex -ge 0 -and $state.result.folder) { Show-LibraryTab 0; [void]$reviewGrid.Focus() }
    })
    $queue.Add_KeyDown({
        if ($_.KeyCode -eq 'Enter' -and $state.result.folder) {
            $_.SuppressKeyPress=$true
            Show-LibraryTab 0
            [void]$reviewGrid.Focus()
        }
    })

    $dialog.ResumeLayout()
    function Resize-Studio {
        $scale = $dialog.DeviceDpi / 96.0
        $collapsed = !$state.result.folder -and $state.tab -lt 2
        $split = if ($collapsed) { $dialog.ClientSize.Height-[int](106*$scale) }
            else { [int](492*$scale + 0.44 * ($dialog.ClientSize.Height-792*$scale)) }
        $pages[0].Visible = !$collapsed -and $state.tab -eq 0
        $pages[1].Visible = !$collapsed -and $state.tab -eq 1
        $nav[0].Enabled = $nav[1].Enabled = [bool]$state.result.folder
        $reload.Visible = !$collapsed -and $state.tab -lt 2
        $publish.Visible = $save.Visible = $resultButton.Visible = !$collapsed
        $editHint.TextAlign = if ($collapsed) { 'MiddleLeft' } else { 'MiddleCenter' }
        if ($collapsed) {
            $editHint.Left=$filmButton.Right+14
            $editHint.Width=$dialog.ClientSize.Width-$editHint.Left-20
            $editHint.Text=if ($state.result.error) { $state.result.error }
                elseif ($state.result.phase -eq 'Vorhandene deutsche Spur') { 'Deutsche Untertitel vorhanden. Dieser Film wird übersprungen.' }
                else { 'Wähle einen fertigen Film für die Prüfung.     Strg+F   Suchen' }
        } else {
            $editHint.Left=$resultButton.Right+9
            $editHint.Width=$save.Left-$editHint.Left-9
        }
        $queue.Height = [Math]::Max(98,$split-$queue.Top-12)
        $emptyQueue.Height = [math]::Max(30,$queue.Height-48)
        foreach ($b in $nav + @($reload)) { $b.Top=$split }
        foreach ($page in $pages) {
            $page.Top=$split+[int](40*$scale)
            $page.Height=[Math]::Max(90,$dialog.ClientSize.Height-$page.Top-[int](61*$scale))
        }
    }
    $state.layoutReady=$true
    Resize-Studio
    $dialog.Add_ClientSizeChanged({ Resize-Studio })
    $dialog.Add_Shown({ Resize-Studio; if ($queue.RowCount) { [void]$queue.Focus() } else { [void]$browse.Focus() }; if ($state.animate) { $motion.Start() } })

    $phaseLabels = @{
        'Wartet' = 'Wartet'
        'Fehler' = 'Film nicht abgeschlossen'
        'Film prüfen' = 'Tonspur prüfen'
        'Whisper analysiert' = 'Ton in Text umwandeln'
        'Spracherkennung gegenprüfen' = 'Sprachwechsel prüfen'
        'Bedeutung prüfen' = 'Übersetzung prüfen'
        'Deutsch vorbereiten' = 'Ins Deutsche übersetzen'
        'Ergebnis speichern' = 'Entwurf und Prüfliste speichern'
        'Zur Prüfung' = 'Bereit zur Prüfung'
        'Vorhandene deutsche Spur' = 'Schon eine deutsche Spur'
        'Keine Vorschläge' = 'Keine Vorschläge'
        'Übersprungen' = 'Bewusst übersprungen'
        'Prüfung nötig' = 'Erneut versuchen'
        'Unterbrochen' = 'Angehalten'
        'Eingespielt' = 'Freigegeben'
    }

    $workSteps = @{
        'Film prüfen' = 1
        'Whisper analysiert' = 2
        'Spracherkennung gegenprüfen' = 2
        'Deutsch vorbereiten' = 3
        'Bedeutung prüfen' = 3
        'Ergebnis speichern' = 4
    }

    function Show-StudioError([string]$message) {
        Set-StudioMode failed 'AKTION NÖTIG'
        $status.Text = 'Aktion fehlgeschlagen'
        $detail.Text=$message
        $tips.SetToolTip($detail,$message)
        $history.AppendText([Environment]::NewLine+$message)
    }

    function Read-LibraryJson([string]$path) {
        if (!(Test-Path -LiteralPath $path -PathType Leaf)) { return }
        $sharing = [IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete
        $reader = [IO.StreamReader]::new([IO.File]::Open($path, 'Open', 'Read', $sharing), [Text.Encoding]::UTF8, $true)
        try { $reader.ReadToEnd() | ConvertFrom-Json -AsHashtable } finally { $reader.Dispose() }
    }

    # Separate monitor windows share one on-disk worker lock.
    function Get-LiveOwner($file) {
        if (![IO.File]::Exists($file)) { return 0 }
        try {
            $ownerId = [int][IO.File]::ReadAllText($file)
            if ($ownerId -gt 0 -and (Get-Process -Id $ownerId -ErrorAction SilentlyContinue)) { return $ownerId }
        } catch { }
        return 0
    }

    function Get-LibraryQueueOwner {
        return (Get-LiveOwner $queueLock) -or (Get-LiveOwner $autoLock)
    }

    function Update-LibraryButtons {
        $busy = [bool]$state.worker -or $state.liveOwner -or (!$Verify -and (Get-LibraryQueueOwner))
        $drive.Enabled = !$busy
        $changeMode.Enabled = $browse.Enabled = !$busy
        $restore.Enabled = !$busy -and [IO.File]::Exists($autoStatus)
        $updated.Visible = $state.auto -and $busy -and [bool]$state.modified
        Show-StudioSteps
        $preview.Enabled = $autoStart.Enabled = !$busy -and [bool]$source.Text
        $canStart = $autoStart.Enabled -and (!$state.result.folder -or $state.preview -or $state.resume)
        $browse.BackColor=if (!$busy -and !$source.Text) { $accentColor } else { $panelColor }
        $browse.ForeColor=if (!$busy -and !$source.Text) { $dialog.BackColor } else { $dialog.ForeColor }
        $autoStart.BackColor = if ($canStart) { $accentColor } else { $panelColor }
        $autoStart.ForeColor = if ($canStart) { $dialog.BackColor } else { $dialog.ForeColor }
        $start.Enabled = [bool]$drive.SelectedItem -and !$busy
        $pick.Enabled = $start.Enabled
        $workbench.Enabled = !$busy
        $publish.Enabled = [bool]$state.result.folder -and $draft.Enabled -and !$draft.ReadOnly -and
            !$state.reviewChanged -and $state.pending -eq 0 -and
            !$busy -and !$state.preview -and [bool]$draft.Text.Trim() -and
            $queue.CurrentRow.Tag.path -eq $state.result.path -and $state.result.phase -ne 'Eingespielt'
        $publish.BackColor = if ($publish.Enabled) { $accentColor } else { $panelColor }
        $publish.ForeColor = if ($publish.Enabled) { $dialog.BackColor } else { $dialog.ForeColor }
        $save.Enabled = $draft.Enabled -and !$draft.ReadOnly -and $state.dirty
        $reload.Enabled = [bool]$state.result.folder -and !$state.preview -and $state.mode -ne 'publish'
        Update-ReviewAction
        $editHint.Text = if ($state.reviewChanged) { 'Änderungen unter „Film prüfen“ abgleichen' }
            elseif ($state.dirty) { 'Ungespeichert  ·  Strg+S' }
            elseif ($state.result.phase -eq 'Eingespielt') { 'Untertitel freigegeben' }
            elseif ($state.preview -and $state.result.folder) { 'Vorschau · schreibgeschützt' }
            elseif ($state.pending) { "Film prüfen · $($state.pending) offen" }
            elseif ($state.saved) { 'Arbeitskopie gespeichert' }
            elseif ($state.result.folder -and $busy) { 'Freigabe nach Ende des Laufs' }
            else { '' }
        $editHint.ForeColor = if ($state.dirty) { $amber } elseif ($state.result.error) { $warning } else { $muted }
        Resize-Studio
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
        $command = if ($mode -in 'auto','preview') { @($autoScript, 'run') } else { @($scriptFile, $mode) }
        foreach ($argument in ($command + $arguments)) { $info.ArgumentList.Add($argument) }
        $state.worker = [Diagnostics.Process]::Start($info)
        $state.mode = $mode
        Set-StudioMode preflight 'VORBEREITUNG'
        $state.stdout = $state.worker.StandardOutput.ReadToEndAsync()
        $state.stderr = $state.worker.StandardError.ReadToEndAsync()
        $start.Enabled = $false
        $pick.Enabled = $false
        $drive.Enabled = $false
        $workbench.Enabled = $false
        $publish.Enabled = $false
        $stop.Enabled = $mode -in 'drive','analyze','auto'
        Update-LibraryButtons
    }

    function Get-DriveTotals {
        $ledger = Read-LibraryJson $ledgerPath
        $letters = @($drive.Items)
        if ($state.auto -and $source.Text) { $letters += $source.Text.Substring(0,2) }
        foreach ($letter in ($letters | Sort-Object -Unique)) {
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

    function Get-CueStamp([double]$milliseconds) {
        $time = [TimeSpan]::FromMilliseconds($milliseconds)
        '{0:00}:{1:00}:{2:00},{3:000}' -f [math]::Floor($time.TotalHours), $time.Minutes, $time.Seconds, $time.Milliseconds
    }

    function Update-ReviewAction {
        $cue = $reviewGrid.CurrentRow.Tag
        $checkRow.Enabled = $draft.Enabled -and !$draft.ReadOnly -and !$state.reviewChanged -and
            [bool]$cue.checkKey -and $state.mode -ne 'publish'
        $checkRow.Text = if ($cue.checkKey -and $state.checkedRows.ContainsKey($cue.checkKey)) {
            'Erneut öffnen'
        } elseif ($cue.checkKey -and !$cue.block) { 'Auslassen bestätigen' } else { 'Geprüft  ·  Strg+Enter' }
        $pendingLabel.Text = if ($draft.Enabled -and !$draft.ReadOnly) { "$($state.pending) offen" } else { '' }
        $pendingLabel.ForeColor = if ($state.pending) { $amber } else { $accentColor }
    }

    # Bind each decision to its exact SRT block, including timing. Unmatched
    # additions and moved blocks require a separate check in the same grid.
    function Sync-ReviewBlocks {
        $blocks = @{}
        $extra = [Collections.Generic.List[object]]::new()
        $state.reviewText = $draft.Text
        $state.blockHashes = [Collections.Generic.List[string]]::new()
        foreach ($block in [regex]::Split($state.reviewText, '\r?\n[ \t]*\r?\n')) {
            if (!$block.Trim()) { continue }
            $state.blockHashes.Add([Convert]::ToHexString([Security.Cryptography.SHA256]::HashData(
                [Text.Encoding]::UTF8.GetBytes($block))).ToLowerInvariant())
            $stamp = [regex]::Match($block, '(?m)^(\d{2,}:\d\d:\d\d,\d{3})[ \t]+-->').Groups[1].Value
            if ($stamp -and !$blocks.ContainsKey($stamp)) { $blocks[$stamp] = $block }
            else { $extra.Add(@{status='manual'; block=$block; stamp=$stamp}) }
        }
        $state.reviewIds = [Collections.Generic.List[int]]::new()
        $i = 0
        $foreignStarts = @{}
        foreach ($cue in $state.review) {
            if ($cue.status -eq 'foreign') { $foreignStarts[(Get-CueStamp $cue.start)] = $true }
        }
        foreach ($cue in $state.review) {
            $i++
            if ($cue.status -notin 'foreign','unclear','overlap') { continue }
            $id = if ($cue.Contains('id')) { [int]$cue.id } else { $i }
            $state.reviewIds.Add($id)
            $cue.checkKey = "cue-$id"
            $cue.stamp = Get-CueStamp $cue.start
            # A competing reading of the same instant must not claim the
            # translated line merely because it was listed first.
            if ($cue.status -eq 'foreign' -or !$foreignStarts.ContainsKey($cue.stamp)) {
                $cue.block = $blocks[$cue.stamp]
                [void]$blocks.Remove($cue.stamp)
            } else { $cue.block = $null }
        }
        foreach ($stamp in $blocks.Keys | Sort-Object) {
            $extra.Add(@{status='manual'; block=$blocks[$stamp]; stamp=$stamp})
        }
        $occurrences = @{}
        foreach ($cue in $extra) {
            $occurrences[$cue.stamp]++
            $cue.checkKey = "extra-$($cue.stamp)-$($occurrences[$cue.stamp])"
        }
        $state.displayCues = @($state.review) + $extra.ToArray()
        $kept = @{}
        $state.pending = 0
        foreach ($cue in $state.displayCues) {
            if (!$cue.checkKey) { continue }
            if ($state.checkedRows.ContainsKey($cue.checkKey) -and
                [string]::Equals($state.checkedRows[$cue.checkKey], $cue.block, [StringComparison]::Ordinal)) {
                $kept[$cue.checkKey] = $cue.block
            } else { $state.pending++ }
        }
        $state.checkedRows = $kept
        $state.reviewChanged = $false
    }

    function Show-ReviewRows {
        if ($state.reviewChanged) { Sync-ReviewBlocks }
        $reviewGrid.Rows.Clear()
        $rows = [Collections.Generic.List[Windows.Forms.DataGridViewRow]]::new()
        $labels = @{ foreign = 'Vorschlag'; unclear = 'Unklar'; overlap = 'Überschneidung'; german = 'Deutsch'; music = 'Musik / Gesang' }
        $labels.manual = 'Ergänzt oder verschoben'
        foreach ($cue in $state.displayCues) {
            $checked = $cue.checkKey -and $state.checkedRows.ContainsKey($cue.checkKey)
            if ($filter.SelectedIndex -eq 5 -and (!$cue.checkKey -or $checked)) { continue }
            if ($filter.SelectedIndex -eq 0 -and $cue.status -eq 'german') { continue }
            if ($filter.SelectedIndex -eq 1 -and $cue.status -notin 'unclear','overlap') { continue }
            if ($filter.SelectedIndex -eq 3 -and $cue.status -ne 'music') { continue }
            if ($filter.SelectedIndex -eq 4 -and ($cue.status -ne 'foreign' -or !$cue.reason)) { continue }
            $time = if ($cue.status -eq 'manual') { $cue.stamp } else { (Get-CueStamp $cue.start).Replace(',','.') }
            $finding = if ($cue.reason) { "$($labels[$cue.status]) · $($cue.reason)" } else { $labels[$cue.status] }
            if ($cue.status -eq 'music') { $finding += ' · Kein automatischer Untertitel' }
            if ($cue.languageRetry) { $finding += " · Sprache neu erkannt ($($cue.autoLanguage) → $($cue.language)). Gegenhören." }
            $row = $reviewGrid.RowTemplate.Clone()
            $decision = if ($draft.ReadOnly) { '—' } elseif ($checked) { 'Geprüft' } elseif ($cue.checkKey) { 'Offen' } else { '—' }
            $shown = if ($cue.block) { $cue.block -replace '^\d+\r?\n','' }
                elseif ($cue.checkKey) { 'Nicht enthalten' }
            if (!$cue.block -and $cue.de) { $finding += " · Vorschlag: $($cue.de)" }
            $row.CreateCells($reviewGrid, [object[]]@($time, $finding, $cue.original, $shown, $decision))
            $row.Tag = $cue
            $rows.Add($row)
            $cell = $row.Cells[1]
            $cell.Style.ForeColor = $cell.Style.SelectionForeColor = switch ($cue.status) {
                foreign { if ($cue.reason) { $amber } else { $accentColor } }
                german { $muted }
                music { $muted }
                default { $amber }
            }
        }
        if ($rows.Count) { $reviewGrid.Rows.AddRange($rows.ToArray()) }
        Update-LibraryButtons
    }

    function Confirm-ReviewRow {
        $row = $reviewGrid.CurrentRow
        if (!$checkRow.Enabled -or !$row.Tag.checkKey -or $state.reviewChanged -or $draft.ReadOnly) { return }
        $key = $row.Tag.checkKey
        if ($state.checkedRows.ContainsKey($key)) {
            $state.checkedRows.Remove($key)
            $state.pending++
            $row.Cells[4].Value = 'Offen'
        } else {
            $state.checkedRows[$key] = $row.Tag.block
            $state.pending--
            $row.Cells[4].Value = 'Geprüft'
            $index = $row.Index
            if ($filter.SelectedIndex -eq 5) { $reviewGrid.Rows.RemoveAt($index); $index-- }
            for ($n = 1; $n -le $reviewGrid.RowCount; $n++) {
                $next = $reviewGrid.Rows[($index + $n) % $reviewGrid.RowCount]
                if ($next.Tag.checkKey -and !$state.checkedRows.ContainsKey($next.Tag.checkKey)) {
                    $reviewGrid.CurrentCell = $next.Cells[0]
                    break
                }
            }
        }
        Update-LibraryButtons
        [void]$reviewGrid.Focus()
    }
    $reviewGrid.Add_CurrentCellChanged({ Update-ReviewAction })
    $checkRow.Add_Click({ Confirm-ReviewRow })

    function Open-ReviewCue($cue) {
        if (!$cue -or !$draft.Enabled) { return }
        if ($cue.status -eq 'music') {
            $reviewHint.Text = 'Musik / Gesang wird nicht automatisch in den Entwurf aufgenommen.'
            return
        }
        $stamp = if ($cue.status -eq 'manual') { $cue.stamp } else { Get-CueStamp $cue.start }
        if ($cue.checkKey -and !$cue.block) {
            $reviewHint.Text = "Nicht im Entwurf bei $stamp. Auslassen bestätigen oder ergänzen."
            return
        }
        $line = [regex]::Match($draft.Text, '(?m)^' + [regex]::Escape($stamp) + '[ \t]+-->[^\r\n]*\r?\n')
        if (!$line.Success) {
            $reviewHint.Text = "Keine Entwurfszeile bei $stamp. Die Stelle bitte manuell abgleichen."
            return
        }
        $offset = $line.Index + $line.Length
        $end = $draft.Text.IndexOf("`r`n`r`n", $offset, [StringComparison]::Ordinal)
        if ($end -lt 0) { $end = $draft.TextLength }
        Show-LibraryTab 1
        [void]$draft.Focus()
        $draft.Select($offset, $end - $offset)
        $draft.ScrollToCaret()
    }
    $reviewGrid.Add_CellDoubleClick({
        if ($_.RowIndex -ge 0) { Open-ReviewCue $reviewGrid.Rows[$_.RowIndex].Tag }
    })

    function Test-ReviewFolder($item) {
        try {
            $folder = $item.folder
            foreach ($path in @([IO.Path]::GetDirectoryName($ledgerPath),$folder)) {
                if ([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint) { return $false }
            }
            foreach ($name in 'review.json','film.json','Bearbeitet.de.forced.srt','Entwurf.de.forced.srt','Freigabe.de.forced.srt','Redaktion.json') {
                $path = Join-Path $folder $name
                if ([IO.File]::Exists($path) -and ([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint)) { return $false }
            }
            $film = Read-LibraryJson (Join-Path $folder 'film.json')
            return $item.path -and $film.source.path -eq $item.path -and [IO.File]::Exists((Join-Path $folder 'review.json'))
        } catch { return $false }
    }

    function Get-ReviewHash($folder, $name) {
        [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData(
            [IO.File]::ReadAllBytes((Join-Path $folder $name)))).ToLowerInvariant()
    }

    function Assert-ReviewCurrent {
        if (!$state.key -or !$draft.Enabled -or $state.key -cne "$($state.result.path)|$($state.result.folder)") {
            throw 'Der Entwurf passt nicht zur Filmauswahl. Bitte erneut prüfen.'
        }
        $edited = Join-Path $state.result.folder 'Bearbeitet.de.forced.srt'
        $saved = [IO.File]::Exists($edited)
        $origin = if ($saved) { $edited } else { Join-Path $state.result.folder 'Entwurf.de.forced.srt' }
        $text = if ([IO.File]::Exists($origin)) { [IO.File]::ReadAllText($origin) }
        if ($state.saved -ne $saved -or ![string]::Equals($state.originalText, $text, [StringComparison]::Ordinal)) {
            throw 'Entwurf extern geändert. Eigene Änderungen kopieren und den Film erneut laden.'
        }
        if ($state.filmHash -ne (Get-ReviewHash $state.result.folder 'film.json') -or
            $state.reviewHash -ne (Get-ReviewHash $state.result.folder 'review.json')) {
            throw 'Film oder Prüfliste extern geändert. Bitte neu laden und erneut prüfen.'
        }
    }

    function Write-ReviewText($name, [string]$content = $draft.Text) {
        if ($state.preview -or $state.result.phase -eq 'Eingespielt') { throw 'Dieser Entwurf ist schreibgeschützt.' }
        if (!(Test-ReviewFolder $state.result)) { throw 'Ergebnis und Film passen nicht zusammen. Bitte erneut prüfen.' }
        Assert-ReviewCurrent
        $target = Join-Path $state.result.folder $name
        $temp = "$target.$([guid]::NewGuid()).tmp"
        try {
            [IO.File]::WriteAllText($temp, $content)
            [IO.File]::Move($temp, $target, ($name -ne 'Bearbeitet.de.forced.srt' -or $state.saved))
        } finally { if ([IO.File]::Exists($temp)) { [IO.File]::Delete($temp) } }
    }

    function Write-EditorialApproval {
        if (!$publish.Enabled -or $state.pending -or $state.reviewChanged -or
            ![string]::Equals($state.reviewText, $draft.Text, [StringComparison]::Ordinal)) {
            throw 'Bitte zuerst alle offenen Stellen unter „Film prüfen“ abgleichen.'
        }
        Assert-ReviewCurrent
        $folder = $state.result.folder
        $digest = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData(
            [Text.Encoding]::UTF8.GetBytes($draft.Text))).ToLowerInvariant()
        if (!$state.saved -or $state.dirty -or $digest -ne (Get-ReviewHash $folder 'Bearbeitet.de.forced.srt')) {
            Write-ReviewText 'Bearbeitet.de.forced.srt'
            $state.originalText = $draft.Text
            $state.saved = $true
            $state.dirty = $false
        }
        Write-ReviewText 'Freigabe.de.forced.srt'
        $proof = @{
            version = 1
            filmSha256 = $state.filmHash
            reviewSha256 = $state.reviewHash
            editedSha256 = $digest
            approvedSha256 = $digest
            reviewedIds = $state.reviewIds.ToArray()
            finalBlockHashes = $state.blockHashes.ToArray()
        }
        Write-ReviewText 'Redaktion.json' ($proof | ConvertTo-Json -Compress)
    }

    function Select-Review {
        if ($state.updating) { return }
        $row = $queue.CurrentRow
        $item = if ($row) { $row.Tag }
        $folder = $item.folder
        $key = "$($item.path)|$folder"
        if ($key -cne $state.key -and $state.dirty) { Save-CurrentDraft }
        if ($folder) {
            $base = [IO.Path]::GetDirectoryName($ledgerPath)
            if ([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($folder)) -ne $base -or
                [IO.Path]::GetFileName($folder) -notmatch '^[a-f0-9]{16}$' -or
                !(Test-ReviewFolder $item)) {
                $folder = $null
                $item.folder = ''
                $item.error = 'Prüfdateien fehlen oder liegen außerhalb des Ergebnisordners.'
            }
        }
        $state.result = $item
        $filmButton.Enabled = [bool]$item.path -and [IO.Path]::GetExtension($item.path) -match '^\.(mkv|mp4|m4v|avi|mov|wmv|webm|ts|m2ts|mpg|mpeg)$'
        $resultButton.Enabled = [bool]$folder
        $skipFilm.Enabled = !$state.auto -and [bool]$item.path -and ($workSteps.ContainsKey($item.phase) -or $item.phase -in 'Wartet','Unterbrochen','Übersprungen')
        $skipFilm.Text = if ($item.phase -eq 'Übersprungen') { 'Film wieder einreihen' } else { 'Diesen Film überspringen' }
        $draft.Enabled = [bool]$folder
        $draft.ReadOnly = [bool]$state.preview -or $item.phase -eq 'Eingespielt'
        Update-LibraryButtons
        if (!$folder -and $state.tab -eq 1) { Show-LibraryTab 0 }
        if ($key -ceq $state.key) { return }
        $reviewHint.Text = if ($item.error) { $item.error }
            elseif ($item.phase -eq 'Vorhandene deutsche Spur') { 'Für diesen Film liegt schon eine deutsche Spur vor.' }
            else { 'Oben einen fertigen Film auswählen.' }
        $state.key = ''
        $state.saved = $false
        $state.originalText = $null
        $state.dirty = $false
        $state.review = @()
        $state.displayCues = @()
        $state.checkedRows = @{}
        $state.pending = 0
        $state.reviewChanged = $true
        $state.loading = $true
        try {
            $draft.Clear()
            $reviewGrid.Rows.Clear()
            if ($folder) {
                $state.filmHash = Get-ReviewHash $folder 'film.json'
                $state.reviewHash = Get-ReviewHash $folder 'review.json'
                $state.review = @(Read-LibraryJson (Join-Path $folder 'review.json'))
                if ($state.reviewHash -ne (Get-ReviewHash $folder 'review.json') -or !(Test-ReviewFolder $item)) {
                    throw 'Filmdaten haben sich geändert. Bitte erneut laden.'
                }
                $music = @($state.review | Where-Object status -eq 'music').Count
                $reading = @($state.review | Where-Object { $_.status -eq 'foreign' -and $_.reason }).Count
                $hint = if ($music) { "Musik / Gesang $music · ohne automatischen Untertitel" }
                    else { 'Doppelklick öffnet die Textstelle' }
                if ($reading) { $hint = "Lesedauer prüfen $reading · $hint" }
                $reviewHint.Text = "$([IO.Path]::GetFileNameWithoutExtension($item.path))  ·  Vorschläge $($item.drafts)  ·  Unklar $($item.unclear)  ·  $hint"
                $tips.SetToolTip($reviewHint, $reviewHint.Text)
                $edited = Join-Path $folder 'Bearbeitet.de.forced.srt'
                $template = Join-Path $folder 'Entwurf.de.forced.srt'
                $state.saved = [IO.File]::Exists($edited)
                $existing = if ($state.saved) { $edited } else { $template }
                if ([IO.File]::Exists($existing)) {
                    $state.originalText = [IO.File]::ReadAllText($existing)
                    $draft.Text = $state.originalText -replace '\r?\n', "`r`n"
                }
            }
            $state.key = $key
        } catch {
            $draft.Enabled = $publish.Enabled = $false
            $reviewHint.Text = "Prüfdateien nicht lesbar. $($_.Exception.Message)"
            return
        } finally { $state.loading = $false }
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

    function Show-StudioSnapshot($snapshot,$activeFilm,[bool]$interrupted) {
        $age = if ($state.modified) { ([datetime]::UtcNow - $state.modified).TotalSeconds } else { 0 }
        $key = Resolve-StudioState $snapshot ([bool]$state.preview) $interrupted $state.problems $state.total $state.finished $state.reviews $age
        $state.lastSnapshot = $snapshot
        $state.lastFilm = $activeFilm
        $updated.Text=if ($state.modified) { 'Stand   '+$state.modified.ToLocalTime().ToString('HH:mm:ss') } else { '' }
                $open = [math]::Max(0,$state.total-$state.finished-$state.filmErrors)
        $totalText.Text = "$($state.finished) von $($state.total) erledigt"
        $caption.Text = 'GESAMTFORTSCHRITT'
        $counts.Text = "$($state.reviews) zur Prüfung   ·   $($state.skipped) übersprungen   ·   $($state.errors) Fehler"
        $counts.ForeColor = if ($state.errors) { $warning } else { $muted }
        $tips.SetToolTip($counts,"$($state.finished) / $($state.total) erledigt · $open offen · $($state.errors) Fehler")
        $status.ForeColor = $dialog.ForeColor
        $title = $null
        $hint = $null
        $path = ''
        $pct = -1
        $label = switch ($key) {
            'active' {
                if ($activeFilm.path) {
                    $path = $activeFilm.path
                    $pct = [int]$activeFilm.percent
                    $title = [IO.Path]::GetFileNameWithoutExtension($path) -replace '(?i)\s+(German|Deutsch|DL|BDRip|BluRay|1080p|720p)\b.*$',''
                    $hint = "$($phaseLabels[$activeFilm.phase])    ·    $open Filme offen"
                    'AKTUELLER FILM'
                } else { $title='Nächsten Film vorbereiten'; $hint='Die Warteschlange läuft automatisch weiter.'; 'IN ARBEIT' }
            }
            'scan' { $title='Filme suchen'; $hint="$($snapshot.scannedFolders) Ordner durchsucht"; $totalText.Text="$($state.total) gefunden"; 'SUCHE' }
            'preflight' { $title='Werkzeuge prüfen'; $hint='Whisper und Übersetzung werden vorbereitet.'; 'VORBEREITUNG' }
            'preview' { $title="$($state.total) Filme gefunden"; $hint='Nur gezählt. Starte die Automatik für die Analyse.'; $totalText.Text='Vorschau'; 'VORSCHAU' }
            'stopping' { $title='Anhalten angefordert'; $hint='Warte auf den letzten gespeicherten Abschnitt.'; 'PAUSE ANGEFORDERT' }
            'stale' {
                $title='Kein neuer Fortschritt'
                $hint="Seit $([math]::Floor($age/60)) Min. kein neuer Status. Prozess vorhanden. Verlauf prüfen."
                'RÜCKMELDUNG AUSSTEHEND'
            }
            'interrupted' {
                $title="Lauf unterbrochen · $open offen"
                $hint='Mit „Fortsetzen“ werden gespeicherte Abschnitte wiederverwendet.'
                $state.resume = $true
                if ($state.auto) { $autoStart.Text='Fortsetzen' } else { $start.Text='Fortsetzen' }
                'UNTERBROCHEN'
            }
            'paused' { $title='Angehalten'; $hint="$open offen. Fortsetzen nutzt die gespeicherten Abschnitte."; 'PAUSE' }
            'failed' {
                if ($snapshot.error -and $open) {
                    $title="Lauf unterbrochen · $open offen"
                    $hint= if ($snapshot.error -like 'Status passt nicht*') { 'Fortsetzen prüft den Ordner erneut und nutzt gespeicherte Ergebnisse.' } else { $snapshot.error }
                } else {
                    $title="Lauf mit Fehlern beendet"
                    $hint= if ($snapshot.error) { $snapshot.error } elseif ($state.filmErrors) {
                        $problem = $snapshot.items | Where-Object error | Select-Object -First 1
                        if ($problem) { [IO.Path]::GetFileNameWithoutExtension($problem.path)+'  ·  '+$problem.error }
                        else { 'Betroffene Filme über „Fehler öffnen“ ansehen und erneut versuchen.' }
                    } else { 'Details zu nicht lesbaren Ordnern im Verlauf.' }
                }
                'AKTION NÖTIG'
            }
            'empty' { $title='Keine Filme gefunden'; $hint='Prüfe den gewählten Ordner und die Dateiformate.'; 'LEER' }
            'review' { $title='Bereit zur Prüfung'; $hint='Prüfe die Entwürfe. Erst deine Freigabe schreibt Untertitel zum Film.'; 'LAUF BEENDET' }
            'done' { $title='Lauf abgeschlossen'; $hint='Alle Filme sind bearbeitet oder übersprungen.'; 'FERTIG' }
        }
        if ($state.scanErrors) { $hint += " · $($state.scanErrors) Scanfehler im Verlauf" }
        Set-StudioMode $key $label $path $pct
        $status.Text = $title
        $detail.Text = $hint
        $tips.SetToolTip($status, $(if ($path) { $path } else { $title }))
        $tips.SetToolTip($detail,$hint)
    }

    function Show-QueueSnapshot([switch]$Force) {
        if ($state.preview) {
            if (!$Force) { return }
            $snapshot = $state.preview
        } else {
            if (!$state.status -or !(Test-Path -LiteralPath $state.status)) { return }
            $modified = (Get-Item -LiteralPath $state.status).LastWriteTimeUtc
            # A worker can disappear without ever writing a final snapshot.
            if (!$Force -and $modified -eq $state.modified -and
                (!$state.liveOwner -or $state.liveOwner -eq (Get-LiveOwner $state.ownerFile))) {
                if ($state.liveOwner -and $state.lastSnapshot -and ([datetime]::UtcNow-$modified).TotalSeconds -ge 300) {
                    Show-StudioSnapshot $state.lastSnapshot $state.lastFilm $false
                }
                return
            }
            $snapshot = Read-LibraryJson $state.status
            if ($state.auto -and $snapshot.root -and $snapshot.root.TrimEnd('\') -ne $source.Text.TrimEnd('\')) { return }
            $state.modified = $modified
        }
        $state.ownerFile = if ($state.auto) { $autoLock } else { $queueLock }
        $ownerPid = if ($snapshot.running) { Get-LiveOwner $state.ownerFile } else { 0 }
        $interrupted = $snapshot.running -and (!$ownerPid -or ($snapshot.ownerPid -and $snapshot.ownerPid -ne $ownerPid))
        $state.liveOwner = if ($interrupted) { 0 } else { $ownerPid }
        $state.runId = if ($state.auto -and $state.liveOwner -and $snapshot.ownerPid -eq $state.liveOwner) { $snapshot.runId }
        if (!$state.worker) { $stop.Enabled = [bool]$state.runId -and !$snapshot.stopRequested }
        # Repaint only the active row between film transitions in a large library.
        $current = $snapshot.current
        $signature = "$($snapshot.runId)|$($snapshot.total)|$($snapshot.completed)|$($snapshot.failed)|$($snapshot.skipped)|$($snapshot.issueCount)|$($current.path)|$($current.phase)|$interrupted|$($snapshot.stopRequested)"
        if (!$Force -and !$interrupted -and $snapshot.running -and $current.path -and $state.signature -eq $signature) {
            if ($state.activeRow) { $state.activeRow.Cells[2].Value = $current.percent; $state.activeRow.Tag.percent = $current.percent }
            $finished = $state.finished
            Set-ProgressValue (($finished * 100 + $current.percent) / [math]::Max(1,[int]$snapshot.total))
            Show-StudioSnapshot $snapshot $current $interrupted
            return
        }
        $state.signature = $signature
        $state.activeRow = $null
        $ledger = Read-LibraryJson $ledgerPath
        $selectedPath = $state.result.path
        $first = $queue.FirstDisplayedScrollingRowIndex
        $needle = $search.Text.Trim()
        $state.updating = $true
        try {
            # Build detached rows, then let WinForms lay out the entire list once.
            $rows = [Collections.Generic.List[Windows.Forms.DataGridViewRow]]::new()
            $selectedIndex = -1
            foreach ($item in $snapshot.items) {
                $latest = if ($ledger -and $item.path) { $ledger[$item.path.ToLowerInvariant()] }
                if ($item.phase -eq 'Zur Prüfung' -and $latest.phase -eq 'Eingespielt' -and $latest.folder -eq $item.folder) {
                    $item.phase = 'Eingespielt'
                }
                if ($interrupted -and $workSteps.ContainsKey([string]$item.phase)) {
                    $item.phase = 'Unterbrochen'
                }
                if ($queueFilter.SelectedIndex -eq 1 -and $item.phase -ne 'Zur Prüfung') { continue }
                if ($queueFilter.SelectedIndex -eq 2 -and !$item.error -and $item.phase -notin 'Prüfung nötig','Fehler') { continue }
                if ($queueFilter.SelectedIndex -eq 3 -and !$workSteps.ContainsKey([string]$item.phase) -and $item.phase -notin 'Wartet','Unterbrochen') { continue }
                $name = [IO.Path]::GetFileNameWithoutExtension($item.path)
                if ($needle -and !$name.Contains($needle, [StringComparison]::OrdinalIgnoreCase)) { continue }
                $row = $queue.RowTemplate.Clone()
                $index = $rows.Count
                $hint = if ($item.error -like 'Leere Whisper-Zeitspanne bei *') {
                    ($item.error -replace '^Leere Whisper-Zeitspanne bei ', 'Zeitmarke ohne Dauer bei ') + ' Erneut prüfen.'
                } elseif ($item.error) { $item.error }
                elseif ($item.retryLast -and $item.phase -eq 'Wartet') { 'Neuer Versuch nach den übrigen Filmen' }
                else { '' }
                $row.CreateCells($queue, [object[]]@($name, ($phaseLabels[$item.phase] ?? $item.phase), $item.percent,
                    $item.lines, $item.unclear, $hint))
                $row.Cells[5].ToolTipText = if ($item.error) { "$hint`n$($item.error)" } else { $hint }
                $row.Tag = $item
                $rows.Add($row)
                $row.Cells[0].ToolTipText = $item.path
                if ($item.phase -eq 'Zur Prüfung' -and !$hint) {
                    $row.Cells[5].Value = if ($item.drafts) { "$($item.drafts) im Entwurf" } else { 'Kein Vorschlag' }
                }
                $cell = $row.Cells[1]
                $cell.Style.ForeColor = $cell.Style.SelectionForeColor = switch ($item.phase) {
                    'Zur Prüfung' { $sea }
                    'Prüfung nötig' { $warning }
                    'Fehler' { $warning }
                    'Unterbrochen' { $amber }
                    'Wartet' { $disabledInk }
                    'Vorhandene deutsche Spur' { $muted }
                    { $workSteps.ContainsKey([string]$_) } { $lilac }
                    default { $dialog.ForeColor }
                }
                if ($item.path -eq $snapshot.current.path) { $state.activeRow = $row }
                if ($item.path -eq $selectedPath) { $selectedIndex = $index }
            }
            $queue.Rows.Clear()
            if ($rows.Count) { $queue.Rows.AddRange($rows.ToArray()) }
            if ($selectedIndex -lt 0 -and !$selectedPath) {
                $current = $queue.Rows | Where-Object { $workSteps.ContainsKey([string]$_.Tag.phase) -or $_.Tag.phase -eq 'Unterbrochen' } |
                    Select-Object -First 1
                if ($current) { $selectedIndex = $current.Index }
            }
            if ($queue.RowCount -gt 0) {
                $queue.CurrentCell = $queue.Rows[[Math]::Max(0, $selectedIndex)].Cells[0]
            }
            if ($first -ge 0 -and $first -lt $queue.RowCount) { $queue.FirstDisplayedScrollingRowIndex = $first }
        } finally { $state.updating = $false }
        $emptyQueue.Visible = $queue.RowCount -eq 0
        $emptyQueue.Text = if ($needle -or $queueFilter.SelectedIndex) { 'Keine Treffer. Suche oder Filter ändern.' }
            elseif ($snapshot.running) { 'Die Filmliste wird vorbereitet…' } else { 'Keine Filme in diesem Lauf.' }
        Select-Review
        # A failed film still needs work, even if its last reported stage reached 100%.
        $complete = $filmErrors = $reviewCount = $skipCount = $intentional = 0
        $active = @()
        foreach ($item in $snapshot.items) {
            if ($item.error -or $item.phase -in 'Prüfung nötig','Fehler') { $filmErrors++; continue }
            if ($item.phase -in 'Zur Prüfung','Vorhandene deutsche Spur','Eingespielt','Keine Vorschläge','Übersprungen') {
                $complete++
                if ($item.phase -eq 'Zur Prüfung') { $reviewCount++ }
                if ($item.phase -eq 'Vorhandene deutsche Spur') { $skipCount++ }
                if ($item.phase -eq 'Übersprungen') { $intentional++ }
            } elseif ($snapshot.running -and !$active.Count -and $workSteps.ContainsKey([string]$item.phase)) {
                $active = @($item)
            }
        }
        $state.finished = $complete
        $state.reviews = $reviewCount
        $state.skipped = $skipCount + $intentional
        $state.filmErrors = $filmErrors
        $total = @($snapshot.items).Count
        $nextReview.Visible = $reviewCount -gt 0
        $scanErrors = [Math]::Max([int]$snapshot.issueCount, [int]$snapshot.issues.Count)
        $errorCount = $filmErrors + $scanErrors
        $hasProblems = [bool]$snapshot.error -or $errorCount -gt 0
        $state.total=$total
        $state.problems=$hasProblems
        $state.errors=$errorCount
        $state.scanErrors=$scanErrors
        $counts.Cursor = if ($filmErrors) { [Windows.Forms.Cursors]::Hand } else { [Windows.Forms.Cursors]::Default }
        Set-ProgressValue ((100 * $complete + ($active.percent | Measure-Object -Sum).Sum) / [math]::Max(1,$total))
        if ($state.preview -or $snapshot.phase -eq 'Suche') { Set-ProgressValue 0 }
        $state.resume = [bool]$snapshot.stopped -or $interrupted -or (!$snapshot.running -and $hasProblems -and !$state.preview)
        $start.Text = if ($state.resume) { 'Fortsetzen' } else { 'Untertitel vorbereiten' }
        $open = [math]::Max(0, $total - $complete - $filmErrors)
        $autoStart.Text = if ($state.resume -and !$open -and $filmErrors -and !$snapshot.stopped) { 'Erneut versuchen' }
            elseif ($state.resume) { 'Fortsetzen' } else { 'Automatik starten' }
        if ($snapshot.stopRequested -or $interrupted -or !$snapshot.running) { $stop.Enabled = $false }
        Show-StudioSnapshot $snapshot ($active | Select-Object -First 1) $interrupted
        if ($state.auto) {
            $lines=@($status.Text,$detail.Text,$snapshot.error)
            if (!$state.preview -and $state.status -eq $autoStatus) {
                $activity = Join-Path (Split-Path $autoStatus) 'batch-status.json.activity.log'
                if ([IO.File]::Exists($activity)) { $lines+=@(Get-Content -LiteralPath $activity -Encoding utf8 -Tail 30 -ErrorAction SilentlyContinue) }
            }
            $lines+=@($snapshot.issues | ForEach-Object { "$($_.path) · $($_.error)" })
            $lines+=@($snapshot.items | Where-Object error | ForEach-Object { "$([IO.Path]::GetFileName($_.path)) · $($_.error)" })
            $history.Text=($lines | Where-Object {$_}) -join [Environment]::NewLine
        } else { Show-Activity }
        if ($state.tab -eq 3) { Show-DriveTotals }
        Update-LibraryButtons
    }

    function Start-LibraryAnalysis($selection) {
        if (Get-LibraryQueueOwner) { throw 'Es läuft bereits eine Vorbereitung. Du kannst im Fenster weiter zuschauen.' }
        if ($state.dirty) { Save-CurrentDraft }
        [void][IO.Directory]::CreateDirectory($monitorFolder)
        $driveName = [string]$drive.SelectedItem
        $prefix = if ($null -eq $selection) { 'drive' } else { 'selection' }
        Reset-AutomaticView
        $state.status = Join-Path $monitorFolder "$prefix-$($driveName.Substring(0,1)).json"
        $state.modified = $null
        $state.resume = $false
        $queueFilter.SelectedIndex = 0
        foreach ($path in @($state.status, "$($state.status).stop")) {
            if (Test-Path -LiteralPath $path) { [IO.File]::Delete($path) }
        }
        $status.Text = 'Filmordner durchsuchen…'
        $detail.Text = 'Ich sammle die Filme auf dem gewählten Laufwerk.'
        Set-ProgressValue 0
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
        if ($state.dirty -and $state.result.folder) {
            Write-ReviewText 'Bearbeitet.de.forced.srt'
            $state.dirty = $false
            $state.saved = $true
            $state.originalText = $draft.Text
            Update-LibraryButtons
        }
    }

    function Reset-AutomaticView {
        if ($state.dirty) { Save-CurrentDraft }
        $state.status = ''
        $state.preview = $null
        $state.modified = $null
        $state.signature = ''
        $state.lastSnapshot=$state.lastFilm=$null
        $caption.Text='BIBLIOTHEK'
        $state.filmErrors=0
        $totalText.Text='Keine Filme geladen'
        Set-StudioMode idle 'BEREIT'
        $state.runId = $null
        $state.liveOwner = 0
        $state.resume = $false
        $counts.Text = ''
        $counts.Cursor = [Windows.Forms.Cursors]::Default
        $tips.SetToolTip($counts, '')
        $status.ForeColor = $dialog.ForeColor
        $stop.Enabled = $false
        Show-LibraryTab 0
        $search.Clear()
        $emptyQueue.Visible = $true
        $emptyQueue.Text = 'Hier erscheinen die gefundenen Filme.'
        $queueFilter.SelectedIndex = 0
        $queue.Rows.Clear()
        Select-Review
        $nextReview.Visible = $false
        Set-ProgressValue 0
        $autoStart.Text = 'Automatik starten'
        $browse.BackColor = if ($source.Text) { $panelColor } else { $accentColor }
        $browse.ForeColor = if ($source.Text) { $dialog.ForeColor } else { $dialog.BackColor }
        $status.Text = if ($source.Text) { 'Bereit zum Start' } else { 'Filmordner auswählen' }
        $detail.Text = 'Unterordner sind enthalten. Erst die Freigabe speichert Untertitel beim Film.'
        $history.Text = 'Nach dem Start erscheinen hier der aktuelle Stand und mögliche Hinweise.'
        Update-LibraryButtons
    }

    function Restore-AutomaticView {
        $snapshot = Read-LibraryJson $autoStatus
        if (!$snapshot.root) { throw 'Kein gespeicherter Lauf gefunden.' }
        Reset-AutomaticView
        $source.Text = $snapshot.root
        $browse.BackColor = $panelColor
        $browse.ForeColor = $dialog.ForeColor
        $state.status = $autoStatus
        Show-QueueSnapshot -Force
        Update-LibraryButtons
    }

    function Switch-Mode([bool]$automatic) {
        if ($state.dirty) { Save-CurrentDraft }
        $state.auto = $automatic
        foreach ($control in $source,$browse,$preview,$autoStart,$restore) { $control.Visible = $automatic }
        foreach ($control in $driveCaption,$drive,$start,$pick,$skipFilm) { $control.Visible = !$automatic }
        Reset-AutomaticView
        if ($automatic) {
            $intro.Text = 'SMAIRYS    /    AUTOMATIK'
            $changeMode.Text = 'Jellyfin-Auswahl'
            if (!$Verify -and [IO.File]::Exists($autoStatus)) { Restore-AutomaticView }
        } else {
            $intro.Text = 'SMAIRYS    /    JELLYFIN'
            $changeMode.Text = 'Zur Automatik'

            if ($drive.SelectedItem) { Show-SelectedDrive }
            else {
                $status.Text = 'Keine Jellyfin-Filmordner erkannt'
                $detail.Text = 'Über „Zur Automatik“ kannst du direkt ein Laufwerk oder einen Filmordner auswählen.'
            }
        }
        Update-LibraryButtons
    }

    function Start-Automatic([bool]$dryRun) {
        if ($state.worker -or (Get-LibraryQueueOwner)) { throw 'Eine andere Verarbeitung läuft bereits.' }
        if (!$source.Text -or ![IO.Directory]::Exists($source.Text)) { throw 'Ordner nicht erreichbar. Laufwerk prüfen oder neu wählen.' }
        Reset-AutomaticView
        $status.Text = 'Filme suchen…'
        $detail.Text = $source.Text
        if ($dryRun) {
            Start-LibraryWorker preview @($source.Text,'--dry-run')
        } else {
            $state.status = $autoStatus
            if ([IO.File]::Exists($autoStatus)) { $state.modified = [IO.File]::GetLastWriteTimeUtc($autoStatus) }
            Start-LibraryWorker auto @($source.Text)
        }
    }

    function Request-LibraryStop {
        if ($state.runId -and (!$state.worker -or ($state.mode -eq 'auto' -and $state.liveOwner -eq $state.worker.Id))) {
            & $node $autoScript stop $state.runId
            if ($LASTEXITCODE -ne 0) { throw 'Der angezeigte Lauf ist nicht mehr aktiv.' }
            $state.stopPending = $false
            $stop.Enabled = $false
            Set-StudioMode stopping 'PAUSE ANGEFORDERT'; $status.Text = 'Anhalten angefordert'; $detail.Text='Warte auf den letzten gespeicherten Abschnitt.'
            return
        }
        if (!$state.worker) { return }
        if ($state.mode -eq 'auto') {
            # Never signal a different window's worker when two starts race.
            # Wait for the worker's own run ID. A late stop marker could reach a successor.
            $state.stopPending = $true
            Set-StudioMode stopping 'PAUSE ANGEFORDERT'; $status.Text = 'Anhalten angefordert'
            return
        }
        [IO.File]::WriteAllText("$($state.status).stop", '')
        $state.stopPending = $false
        $stop.Enabled = $false
        Set-StudioMode stopping 'PAUSE ANGEFORDERT'; $status.Text = 'Anhalten angefordert'
        $detail.Text = 'Fertige Abschnitte bleiben gespeichert. Eine laufende Übersetzung wird noch abgeschlossen.'
    }

    $changeMode.Add_Click({ try { Switch-Mode (!$state.auto) } catch { Show-StudioError $_.Exception.Message } })
    $restore.Add_Click({ try { Restore-AutomaticView } catch { Show-StudioError $_.Exception.Message } })
    $browse.Add_Click({
        $chooser = [Windows.Forms.FolderBrowserDialog]::new()
        $chooser.Description = 'Laufwerk oder Filmordner einschließlich Unterordnern wählen'
        $chooser.ShowNewFolderButton = $false
        try {
            if ($chooser.ShowDialog($dialog) -eq 'OK') {
                $source.Text = $chooser.SelectedPath
                Reset-AutomaticView
                Show-DriveTotals
            }
        } catch { Show-StudioError $_.Exception.Message }
        finally { $chooser.Dispose() }
    })
    $preview.Add_Click({ try { Start-Automatic $true } catch { Show-StudioError $_.Exception.Message } })
    $autoStart.Add_Click({ try { Start-Automatic $false } catch { Show-StudioError $_.Exception.Message } })

    $draft.Add_TextChanged({
        if ($state.loading) { return }
        if ($draft.Enabled -and !$draft.ReadOnly) { $state.dirty = $state.reviewChanged = $true }
        Update-LibraryButtons
    })
    $queue.Add_SelectionChanged({
        if ($state.updating) { return }
        try {
            if ($state.dirty) { Save-CurrentDraft }
            Select-Review
        } catch { Show-StudioError $_.Exception.Message }
    })
    $filter.Add_SelectedIndexChanged({ Show-ReviewRows })
    function Refresh-QueueFilter {
        try {
            if ($state.dirty) { Save-CurrentDraft }
            Show-QueueSnapshot -Force
        } catch { Show-StudioError $_.Exception.Message }
    }
    $queueFilter.Add_SelectedIndexChanged({ Refresh-QueueFilter })
    function Toggle-FilmProblems {
        if ($counts.Cursor -ne [Windows.Forms.Cursors]::Hand) { return }
        try {
            if ($state.dirty) { Save-CurrentDraft }
            $search.Clear()
            $queueFilter.SelectedIndex = if ($queueFilter.SelectedIndex -eq 2) { 0 } else { 2 }
        } catch { Show-StudioError $_.Exception.Message }
    }
    $counts.Add_Click({ Toggle-FilmProblems })
    $searchDelay = [Windows.Forms.Timer]::new()
    $searchDelay.Interval = 250
    $searchDelay.Add_Tick({ $searchDelay.Stop(); Refresh-QueueFilter })
    $search.Add_TextChanged({
        $searchDelay.Stop()
        if ($state.status -or $state.preview) { $searchDelay.Start() }
    })
    $dialog.Add_KeyDown({
        if ($_.Control -and $_.KeyCode -eq 'F') {
            $_.SuppressKeyPress = $true
            [void]$search.Focus()
            $search.SelectAll()
        } elseif ($_.Control -and $_.KeyCode -eq 'S') {
            $_.SuppressKeyPress = $true
            $save.PerformClick()
        } elseif ($_.Control -and $_.KeyCode -eq 'Enter' -and $reviewGrid.Focused) {
            $_.SuppressKeyPress = $true
            if (!$state.confirmHeld) {
                $state.confirmHeld = $true
                Confirm-ReviewRow
            }
        } elseif ($_.KeyCode -eq 'Escape' -and $draft.Focused) {
            $_.SuppressKeyPress = $true
            Show-LibraryTab 0
            [void]$reviewGrid.Focus()
        } elseif ($search.Focused -and $_.KeyCode -eq 'Escape') {
            $_.SuppressKeyPress = $true
            $search.Clear()
        }
    })
    $dialog.Add_KeyUp({ if ($_.KeyCode -eq 'Enter') { $state.confirmHeld = $false } })
    $dialog.Add_Deactivate({ $state.confirmHeld = $false })
    $nextReview.Add_Click({
        $currentPath = $state.result.path
        $search.Clear()
        $searchDelay.Stop()
        $queueFilter.SelectedIndex = 1
        Refresh-QueueFilter
        $rows = @($queue.Rows)
        if (!$rows.Count) { return }
        $current = ($rows | Where-Object { $_.Tag.path -eq $currentPath } | Select-Object -First 1)
        $index = if ($current) { ($current.Index + 1) % $rows.Count } else { 0 }
        $queue.CurrentCell = $rows[$index].Cells[0]
        Show-LibraryTab 0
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
    function Resume-Selection {
        $path = "$($state.status).queue.json"
        $selection = @(Read-LibraryJson $path)
        if (!$selection.Count -or @($selection | Where-Object { !$_.path }).Count) {
            throw 'Die frühere Filmauswahl fehlt oder ist unvollständig. Bitte Filme erneut auswählen.'
        }
        Start-LibraryAnalysis $selection
    }
    $start.Add_Click({
        try {
            if ($state.resume -and [IO.Path]::GetFileName($state.status) -like 'selection-*') {
                Resume-Selection
            } else {
                Start-LibraryAnalysis $null
            }
        } catch { Show-StudioError $_.Exception.Message }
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
            Update-LibraryButtons
            $status.Text = 'Einzelner Ausschnitt geöffnet'
            $detail.Text = 'Schließe das Ausschnittfenster, um hier weiterzuarbeiten.'
        } catch { $detail.Text = $_.Exception.Message }
    })
    $pick.Add_Click({
        try { $status.Text = 'Filmordner lesen…'; Start-LibraryWorker inventory @([string]$drive.SelectedItem) }
        catch { Show-StudioError $_.Exception.Message }
    })
    $stop.Add_Click({ try { Request-LibraryStop } catch { Show-StudioError $_.Exception.Message } })
    $filmButton.Add_Click({ try { Invoke-Item -LiteralPath $state.result.path } catch { Show-StudioError $_.Exception.Message } })
    $resultButton.Add_Click({ Invoke-Item -LiteralPath $state.result.folder })
    $save.Add_Click({ try { Save-CurrentDraft } catch { Show-StudioError $_.Exception.Message } })
    function Reload-CurrentDraft {
        $state.dirty = $false
        $state.key = ''
        Select-Review
    }
    $reload.Add_Click({
        try {
            if ($state.dirty) {
                $answer = [Windows.Forms.MessageBox]::Show($dialog,
                    'Ungespeicherte Änderungen verwerfen und die gespeicherte Fassung neu laden?',
                    'Entwurf neu laden', 'OKCancel', 'Warning', 'Button2')
                if ($answer -ne 'OK') { return }
            }
            Reload-CurrentDraft
        } catch { Show-StudioError $_.Exception.Message }
    })
    function Get-CsvText([string]$text) {
        if ($text -match '^\s*[=+@-]') { return "'" + $text }
        return $text
    }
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
                            Film = Get-CsvText ([IO.Path]::GetFileNameWithoutExtension($_.path))
                            Filmdatei = $_.path
                            Status = $_.phase
                            Transkribiert = $_.transcribed
                            Zeilen = $_.lines
                            'Vorschläge' = $_.drafts
                            Unklar = $_.unclear
                            Fehler = Get-CsvText $_.error
                            StandUTC = $_.updatedUtc
                            Ergebnisordner = $_.folder
                        }
                    } | Export-Csv -LiteralPath $saveDialog.FileName -UseCulture -Encoding utf8BOM -NoTypeInformation
                }
                $status.Text = 'Statistik exportiert.'
            }
        } catch { Show-StudioError $_.Exception.Message }
        finally { $saveDialog.Dispose() }
    })
    $publish.Add_Click({
        try {
            if ($state.preview -or $state.worker -or (Get-LibraryQueueOwner)) { throw 'Freigabe ist erst nach der Verarbeitung möglich.' }
            if (!$draft.Text.Trim()) { throw 'Für diesen Film fehlt ein deutscher Untertiteltext.' }
            $target = [IO.Path]::ChangeExtension($state.result.path,'de.forced.srt')
            $reviewKey = $state.key
            $approvedText = $draft.Text
            $message = "Alle $($state.checkedRows.Count) Stellen sind geprüft. Stimmen Aussagen, Anreden und Einblendzeiten auch im fertigen Entwurf?`r`n`r`nMit OK wird nur die Fassung im Editor als separate Untertiteldatei gespeichert.`r`n`r`n$target"
            if ($state.result.unclear) {
                $message += "`r`n`r`nBitte auch $($state.result.unclear) ursprünglich unklare Stellen berücksichtigen."
            }
            $answer = [Windows.Forms.MessageBox]::Show($dialog, $message, 'Untertitel freigeben', 'OKCancel', 'Question', 'Button2')
            if ($answer -ne 'OK') { return }
            if (!$reviewKey -or $reviewKey -cne $state.key -or $approvedText -cne $draft.Text -or !$publish.Enabled -or (Get-LibraryQueueOwner)) {
                throw 'Auswahl, Entwurf oder Verarbeitung haben sich geändert. Bitte nochmals prüfen.'
            }
            Write-EditorialApproval
            $status.Text = 'Untertitel validieren und einspielen…'
            Start-LibraryWorker publish @($state.result.folder)
        } catch { Show-StudioError $_.Exception.Message }
    })

    function Show-SelectedDrive {
        if ($state.auto -or $state.worker -or !$drive.SelectedItem) { return }
        if ($state.dirty) { Save-CurrentDraft }
        $letter = ([string]$drive.SelectedItem).Substring(0,1)
        Reset-AutomaticView
        $snapshots = @(
            if ([IO.Directory]::Exists($monitorFolder)) {
                Get-ChildItem -LiteralPath $monitorFolder -File -Filter "*-$letter.json" | Sort-Object LastWriteTimeUtc -Descending
            }
        )
        $state.status = if ($snapshots.Count) { $snapshots[0].FullName } else { '' }
        if ($state.status) { Show-QueueSnapshot -Force }
        else {
            $queue.Rows.Clear(); Select-Review; Set-ProgressValue 0
            $counts.Text = ''
            $emptyQueue.Visible = $true
            $status.Text = 'Bereit'
            $detail.Text = 'Untertitel für das gesamte Laufwerk oder einzelne Filme vorbereiten.'
            $start.Text = 'Untertitel vorbereiten'
            $nextReview.Visible = $false
            $state.resume = $false
            Show-Activity
        }
    }
    $drive.Add_SelectedIndexChanged({ try { Show-SelectedDrive } catch { Show-StudioError $_.Exception.Message } })

    $timer = [Windows.Forms.Timer]::new()
    $timer.Interval = 900
    $timer.Add_Tick({
        try {
            if ($state.stopPending -and $state.worker -and !$state.worker.HasExited) { Request-LibraryStop }
            if (!$state.worker -or (!$state.worker.HasExited -and $state.mode -in 'drive','analyze','auto')) {
                try { Show-QueueSnapshot } catch { Show-StudioError $_.Exception.Message }
            }
            Update-LibraryButtons
            if (!$state.worker -or !$state.worker.HasExited) { return }
            $code = $state.worker.ExitCode
            $output = $state.stdout.GetAwaiter().GetResult()
            $errors = $state.stderr.GetAwaiter().GetResult()
            $mode = $state.mode
            $state.worker.Dispose()
            $state.worker = $null
            $state.mode = ''
            $state.stopPending = $false
            $drive.Enabled = $true
            $workbench.Enabled = $true
            $start.Enabled = [bool]$drive.SelectedItem
            $pick.Enabled = $start.Enabled
            $stop.Enabled = $false
            Select-Review
            if ($state.closeAfterStop) { $dialog.Close(); return }
            if ($mode -notin 'drive','analyze','auto') { Set-StudioMode idle 'BEREIT' }
            if ($mode -eq 'preview' -and $code -eq 0) {
                $state.preview = $output | ConvertFrom-Json -AsHashtable
                Show-QueueSnapshot -Force
            } elseif ($mode -eq 'auto') {
                Show-QueueSnapshot -Force
                if ($code -ne 0 -and $errors.Trim()) {
                    $lastError = ($errors.Trim() -split '\r?\n')[-1]
                    if (!$state.resume -or !$history.Text.Contains($lastError)) {
                        Set-StudioMode failed 'AKTION NÖTIG'; $status.Text = 'Automatik konnte nicht weiterarbeiten'
                        $detail.Text = $lastError
                    }
                    $history.Text += [Environment]::NewLine + $errors
                }
            } elseif ($mode -eq 'excerpt' -and $code -eq 0) {
                $status.Text = 'Bereit'
                $detail.Text = 'Untertitel für das gesamte Laufwerk oder einzelne Filme vorbereiten.'
                if ($state.auto) { if ($state.status -or $state.preview) { Show-QueueSnapshot -Force } else { Reset-AutomaticView } }
                else { Show-SelectedDrive }
            } elseif ($mode -eq 'inventory' -and $code -eq 0) {
                $status.Text = 'Bereit'
                Choose-Inventory @($output | ConvertFrom-Json -AsHashtable)
            } elseif ($mode -eq 'publish' -and $code -eq 0) {
                Show-QueueSnapshot -Force
                Set-StudioMode done 'FREIGEGEBEN'; $status.Text = 'Untertitel für Jellyfin freigegeben'
                $detail.Text = 'Aktualisiere die Bibliothek in Jellyfin und prüfe die Spur im Player.'
            } elseif ($code -ne 0 -and (!$state.status -or !(Test-Path -LiteralPath $state.status) -or $mode -notin 'drive','analyze')) {
                Set-StudioMode failed 'AKTION NÖTIG'; $status.Text = 'Arbeitsschritt konnte nicht abgeschlossen werden'
                $detail.Text = (($errors -split '\r?\n' | Where-Object { $_ }) | Select-Object -Last 1)
            } else { Show-QueueSnapshot -Force }
            Update-LibraryButtons
        } catch { Show-StudioError $_.Exception.Message }
    })

    $dialog.Add_FormClosing({
        if ($state.worker -and !$state.worker.HasExited) {
            $state.closeAfterStop = $true
            $_.Cancel = $true
            if ($state.mode -in 'drive','analyze','auto') {
                try { Request-LibraryStop } catch { $status.Text = $_.Exception.Message; $state.closeAfterStop = $false; return }
                $status.Text = 'Speichert den Zwischenstand und schließt…'
            } else { $status.Text = 'Schließt nach dem aktuellen Arbeitsschritt…' }
            $_.Cancel = $true
            return
        }
        try { if ($state.dirty) { Save-CurrentDraft } }
        catch { $_.Cancel = $true; $status.Text = "Speichern fehlgeschlagen: $($_.Exception.Message)"; return }
        $timer.Stop()
    })
    try {
        $rootLines = & $node $scriptFile drives 2>$null
        if ($LASTEXITCODE -ne 0) { $rootLines = '[]' }
        $letters = @(($rootLines | ConvertFrom-Json) | ForEach-Object { $_.Substring(0, 2).ToUpperInvariant() } | Sort-Object -Unique)
        if ($letters.Count) {
            $drive.Items.AddRange([object[]]$letters)
            $default = $letters | Where-Object { $_ -ne $env:SystemDrive } | Select-Object -First 1
            if ($default) { $drive.SelectedItem = $default } else { $drive.SelectedIndex = 0 }
        } else { $status.Text = 'Keine lokalen Jellyfin-Filmlaufwerke gefunden.' }
        try { Switch-Mode $true } catch { Show-StudioError $_.Exception.Message }
        Show-DriveTotals
        Update-LibraryButtons
        if ($Verify) {
            if (!$letters.Count -or $stats.RowCount -ne $letters.Count -or !$start.Enabled) { throw 'Laufwerke oder Übersicht fehlen.' }
            if ($VerifyStatus) {
                $source.Text = [string](Read-LibraryJson $VerifyStatus).root
                $browse.BackColor = $panelColor
                $browse.ForeColor = $dialog.ForeColor
                $state.status = $VerifyStatus
                Show-QueueSnapshot -Force
                if ($queue.RowCount -lt 2 -or (!$VerifyActions -and $state.percent -ne 100)) { throw 'Filmstatus fehlt.' }
                $queue.CurrentCell = $queue.Rows[1].Cells[0]
                Select-Review
                if (!$draft.Text.Trim() -or $reviewGrid.RowCount -lt 1 -or ($state.pending -and $publish.Enabled)) { throw 'Prüfansicht fehlt.' }
            }
            if ($VerifyActions) { & $VerifyActions }
            if ($env:JFS_PREVIEW_PNG) {
                $dialog.ShowInTaskbar = $false
                $dialog.Opacity = 0
                $dialog.Show()
                $dialog.Refresh()
                $bmp = [Drawing.Bitmap]::new($dialog.Width, $dialog.Height)
                try {
                    $dialog.DrawToBitmap($bmp, [Drawing.Rectangle]::new(0,0,$bmp.Width,$bmp.Height))
                    $bmp.Save($env:JFS_PREVIEW_PNG, [Drawing.Imaging.ImageFormat]::Png)
                } finally { $bmp.Dispose() }
            }
            return "Monitor-Prüfung mit $($letters.Count) Jellyfin-Laufwerken bestanden."
        }
        $timer.Start()
        [void]$dialog.ShowDialog($owner)
    } finally { $motion.Dispose(); $small.Dispose(); $big.Dispose(); $timer.Dispose(); $searchDelay.Dispose(); $tips.Dispose(); $dialog.Dispose(); $strong.Dispose() }
}
