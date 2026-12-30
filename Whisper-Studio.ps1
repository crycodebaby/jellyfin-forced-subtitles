#requires -Version 7.0
# Lokaler Editor für abgeschlossene Analysen. Die CLI entscheidet über alle Übergänge.
function Format-StudioTime([long] $Ms) {
    '{0:00}:{1:00}:{2:00},{3:000}' -f [math]::Floor($Ms/3600000), [math]::Floor($Ms/60000%60), [math]::Floor($Ms/1000%60), ($Ms%1000)
}
function Read-StudioTime([string] $Stamp) {
    if ($Stamp -notmatch '^([0-9]{2}):([0-5][0-9]):([0-5][0-9])[,.]([0-9]{3})$') { throw 'Zeit bitte im Format 00:00:00,000 eingeben.' }
    ([int]$Matches[1]*3600 + [int]$Matches[2]*60 + [int]$Matches[3])*1000 + [int]$Matches[4]
}

function Show-WhisperStudio([scriptblock] $Verify, [scriptblock] $Pilot) {
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
    if ($Verify) { [System.Windows.Media.RenderOptions]::ProcessRenderMode = 'SoftwareOnly' }
    $window = [System.Windows.Markup.XamlReader]::Parse(@'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
    Title="Smairys Whisper Studio" WindowStartupLocation="CenterScreen" Width="1150" Height="790" MinWidth="940" MinHeight="620"
    Background="#F4F7FA" FontFamily="Segoe UI" Foreground="#152C44" FontSize="15" UseLayoutRounding="True"
    TextOptions.TextFormattingMode="Display" Language="de-DE">
<Window.Resources>
  <Style TargetType="Button">
    <Setter Property="Background" Value="White"/><Setter Property="Foreground" Value="#173C50"/>
    <Setter Property="BorderBrush" Value="#CCD8E1"/><Setter Property="Padding" Value="16,9"/>
    <Setter Property="FontWeight" Value="SemiBold"/><Setter Property="Cursor" Value="Hand"/>
    <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button">
        <Border x:Name="Surface" Background="{TemplateBinding Background}" CornerRadius="7" BorderThickness="1" BorderBrush="{TemplateBinding BorderBrush}">
          <Border x:Name="Focus" BorderThickness="2" CornerRadius="6" Padding="{TemplateBinding Padding}">
            <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center" RecognizesAccessKey="True"/>
          </Border>
        </Border>
        <ControlTemplate.Triggers>
          <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="Surface" Property="Opacity" Value=".82"/></Trigger>
          <Trigger Property="IsKeyboardFocused" Value="True"><Setter TargetName="Focus" Property="BorderBrush" Value="#E3A026"/></Trigger>
          <Trigger Property="IsPressed" Value="True"><Setter TargetName="Surface" Property="Opacity" Value=".65"/></Trigger>
          <Trigger Property="IsEnabled" Value="False"><Setter TargetName="Surface" Property="Opacity" Value=".55"/></Trigger>
        </ControlTemplate.Triggers>
    </ControlTemplate></Setter.Value></Setter>
  </Style>
  <Style x:Key="Action" TargetType="Button" BasedOn="{StaticResource {x:Type Button}}">
    <Setter Property="Background" Value="#006D68"/><Setter Property="Foreground" Value="White"/><Setter Property="BorderBrush" Value="#006D68"/>
  </Style>
  <Style x:Key="Quiet" TargetType="Button" BasedOn="{StaticResource {x:Type Button}}">
    <Setter Property="Background" Value="#213B56"/><Setter Property="Foreground" Value="#F2F9FF"/><Setter Property="BorderBrush" Value="#476079"/>
  </Style>
  <Style x:Key="Caption" TargetType="TextBlock">
    <Setter Property="Foreground" Value="#466074"/><Setter Property="FontSize" Value="14"/><Setter Property="FontWeight" Value="SemiBold"/>
  </Style>
  <Style TargetType="TextBox">
    <Setter Property="BorderBrush" Value="#AABFCD"/><Setter Property="BorderThickness" Value="1"/>
    <Setter Property="Padding" Value="8,6"/><Setter Property="Foreground" Value="#102A40"/>
    <Style.Triggers><Trigger Property="IsKeyboardFocused" Value="True"><Setter Property="BorderBrush" Value="#006D68"/></Trigger></Style.Triggers>
  </Style>
</Window.Resources>
<Grid>
  <Grid.ColumnDefinitions><ColumnDefinition Width="254"/><ColumnDefinition/></Grid.ColumnDefinitions>
  <DockPanel Background="#142C45" LastChildFill="True">
    <StackPanel DockPanel.Dock="Top">
      <StackPanel Orientation="Horizontal" Margin="21,29,8,28">
        <Path Stroke="#66DEC8" StrokeThickness="4" StrokeStartLineCap="Round" StrokeEndLineCap="Round" VerticalAlignment="Center"
          Data="M2,18 L2,24 M10,10 L10,32 M18,3 L18,39 M26,14 L26,28 M34,8 L34,34 M42,18 L42,24"/>
        <StackPanel Margin="15,0,0,0">
          <TextBlock Text="Smairys" Foreground="#A1BDC9" FontSize="14"/>
          <TextBlock Text="Whisper Studio" Foreground="White" FontSize="20" FontWeight="SemiBold"/>
        </StackPanel>
      </StackPanel>
      <Button Name="Import" Content="Analyse öffnen…" Style="{StaticResource Quiet}" Margin="18,0,18,24" ToolTip="Abgeschlossenen Analyseordner wählen"/>
      <DockPanel Margin="22,0,22,12">
        <TextBlock Name="Count" DockPanel.Dock="Right" FontSize="14" Foreground="#A7C6DA"/>
        <TextBlock Text="Aufträge" FontSize="14" FontWeight="SemiBold" Foreground="#B6CEE0"/>
      </DockPanel>
    </StackPanel>
    <StackPanel DockPanel.Dock="Bottom" Margin="18,16,18,22">
      <Button Name="Refresh" Style="{StaticResource Quiet}" Content="Aktualisieren"/>
      <CheckBox Name="Reduce" Margin="3,18,0,0" FontSize="14" VerticalContentAlignment="Center" Foreground="#DBE9F4" Content="Bewegung reduzieren"/>
    </StackPanel>
    <ListBox Name="Jobs" Margin="10,0" Background="Transparent" BorderThickness="0" ScrollViewer.HorizontalScrollBarVisibility="Disabled"
        HorizontalContentAlignment="Stretch" AutomationProperties.Name="Aufträge">
      <ListBox.ItemContainerStyle><Style TargetType="ListBoxItem">
        <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="ListBoxItem">
          <Border Name="Entry" CornerRadius="6" Margin="0,2" Padding="12,10" BorderThickness="2" Background="Transparent">
            <ContentPresenter/>
          </Border>
          <ControlTemplate.Triggers>
            <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="Entry" Property="Background" Value="#1B3857"/></Trigger>
            <Trigger Property="IsSelected" Value="True"><Setter TargetName="Entry" Property="Background" Value="#2B4B66"/><Setter TargetName="Entry" Property="BorderBrush" Value="#4DBFAF"/></Trigger>
            <Trigger Property="IsKeyboardFocusWithin" Value="True"><Setter TargetName="Entry" Property="BorderBrush" Value="#F2B844"/></Trigger>
          </ControlTemplate.Triggers>
        </ControlTemplate></Setter.Value></Setter>
      </Style></ListBox.ItemContainerStyle>
      <ListBox.ItemTemplate><DataTemplate><StackPanel>
        <TextBlock Text="{Binding Name}" FontWeight="SemiBold" Foreground="White" TextTrimming="CharacterEllipsis" ToolTip="{Binding Name}"/>
        <TextBlock Text="{Binding Label}" Margin="0,3,0,0" FontSize="13" Foreground="#A1E3D8" TextWrapping="Wrap"/>
        <TextBlock Margin="0,4,0,0" Text="{Binding Phase}" FontSize="13" Foreground="#C5E4EC"/>
      </StackPanel></DataTemplate></ListBox.ItemTemplate>
    </ListBox>
  </DockPanel>
  <Grid Grid.Column="1" Margin="32,25,32,23">
    <Grid.RowDefinitions><RowDefinition Height="Auto"/><RowDefinition/><RowDefinition Height="Auto"/></Grid.RowDefinitions>
    <StackPanel>
      <DockPanel>
        <Border Name="Simulation" DockPanel.Dock="Right" CornerRadius="5" Padding="9,4" Background="#FFF0CF" VerticalAlignment="Center">
          <TextBlock Name="Origin" Foreground="#784900" FontWeight="SemiBold" FontSize="13"/>
        </Border>
        <TextBlock Name="Phase" DockPanel.Dock="Left" FontWeight="SemiBold" Foreground="#006D68" FontSize="15" VerticalAlignment="Center"/>
        <TextBlock Name="BindingLabel" Margin="16,0,10,0" Foreground="#466074" FontSize="14" TextWrapping="Wrap" VerticalAlignment="Center"/>
      </DockPanel>
      <TextBlock Name="Title" FontSize="29" FontWeight="SemiBold" Margin="0,5,0,5" TextTrimming="CharacterEllipsis"/>
      <TextBlock Name="Detail" TextWrapping="Wrap" Foreground="#455D72" Margin="0,0,0,12" AutomationProperties.LiveSetting="Polite"/>
      <DockPanel Name="Meter" Margin="0,0,0,4">
        <TextBlock Name="Progress" FontSize="14" FontWeight="SemiBold" DockPanel.Dock="Right" Margin="16,0,0,0"/>
        <ProgressBar Name="Bar" Height="7" VerticalAlignment="Center" Background="#DAE3EA" Foreground="#007F77" BorderThickness="0" AutomationProperties.Name="Geprüfte Stellen">
          <ProgressBar.Template><ControlTemplate TargetType="ProgressBar">
            <Grid Name="PART_Track" Background="{TemplateBinding Background}">
              <Border Name="PART_Indicator" Background="{TemplateBinding Foreground}" HorizontalAlignment="Left"/>
            </Grid>
          </ControlTemplate></ProgressBar.Template>
        </ProgressBar>
      </DockPanel>
    </StackPanel>
    <ScrollViewer Grid.Row="1" VerticalScrollBarVisibility="Auto" HorizontalScrollBarVisibility="Disabled" Margin="0,15,0,12" Focusable="False">
      <StackPanel Name="Body">
        <Border Name="Hint" CornerRadius="10" Background="White" Padding="28,30" BorderThickness="1" BorderBrush="#D9E3EB">
          <StackPanel>
            <Path Stroke="#067770" StrokeThickness="3" StrokeLineJoin="Round" Data="M2,2 H58 V39 H2 Z M10,23 H20 M25,23 H47 M10,31 H32 M37,31 H51" HorizontalAlignment="Left"/>
            <TextBlock Name="HintTitle" Margin="0,15,0,8" FontSize="22" FontWeight="SemiBold" TextWrapping="Wrap"/>
            <TextBlock Name="HintText" Foreground="#455D72" TextWrapping="Wrap" LineHeight="24"/>
          </StackPanel>
        </Border>
        <StackPanel Name="Editor">
          <DockPanel Margin="0,0,0,13">
            <StackPanel Orientation="Horizontal" DockPanel.Dock="Right">
              <Button Name="Prev" Content="‹" FontSize="21" Padding="12,0" ToolTip="Vorherige Stelle" AutomationProperties.Name="Vorherige Stelle"/>
              <TextBlock Name="Index" VerticalAlignment="Center" Margin="12,0" FontSize="14" FontWeight="SemiBold"/>
              <Button Name="Next" Content="›" FontSize="21" Padding="12,0" ToolTip="Nächste Stelle" AutomationProperties.Name="Nächste Stelle"/>
            </StackPanel>
            <ComboBox Name="Filter" HorizontalAlignment="Left" VerticalContentAlignment="Center" Width="215" Height="34" AutomationProperties.Name="Stellen filtern">
              <ComboBoxItem Content="Auffällige Stellen"/><ComboBoxItem Content="Noch zu prüfen"/><ComboBoxItem Content="Alle Stellen"/>
              <ComboBoxItem Content="Sprachwechsel" Visibility="Collapsed" ToolTip="Freiwillige Textprüfung automatisch ausgelassener Stellen"/>
            </ComboBox>
          </DockPanel>
          <Border Background="White" CornerRadius="10" BorderThickness="1" BorderBrush="#D3E0E9" Padding="22,19,22,20">
            <StackPanel>
              <Border Name="ReasonBox" Background="#FFF0CF" CornerRadius="5" Padding="12,8" Margin="0,0,0,16">
                <TextBlock Name="Reason" Foreground="#754A0A" TextWrapping="Wrap"/>
              </Border>
              <TextBlock Name="NoRows" TextWrapping="Wrap" Foreground="#455D72"/>
              <StackPanel Name="Fields">
                <Grid Margin="0,0,0,16">
                  <Grid.ColumnDefinitions><ColumnDefinition Width="Auto"/><ColumnDefinition/><ColumnDefinition Width="Auto"/></Grid.ColumnDefinitions>
                  <StackPanel><TextBlock Text="Anzeige ab" Style="{StaticResource Caption}" Margin="0,0,0,4"/>
                    <TextBox Name="Start" FontFamily="Consolas" FontSize="16" AutomationProperties.Name="Beginn" Width="140"/>
                  </StackPanel>
                  <Grid Grid.Column="1" VerticalAlignment="Bottom" Margin="14,0,14,9" Height="19">
                    <Border Background="#C3E8E4" Margin="1,4" CornerRadius="3"/>
                    <Border Background="#05756E" HorizontalAlignment="Left" CornerRadius="1" Width="3"/>
                    <Border Background="#05756E" HorizontalAlignment="Right" CornerRadius="1" Width="3"/>
                    <TextBlock Name="Span" HorizontalAlignment="Center" Padding="9,0" Background="White" Foreground="#245965" FontSize="13" FontWeight="SemiBold"/>
                  </Grid>
                  <StackPanel Grid.Column="2"><TextBlock Text="Anzeige bis" Style="{StaticResource Caption}" Margin="0,0,0,4"/>
                    <TextBox Name="End" FontFamily="Consolas" FontSize="16" AutomationProperties.Name="Ende" Width="140"/>
                  </StackPanel>
                </Grid>
                <TextBlock Name="Speech" Foreground="#466074" FontSize="13" Margin="0,-7,0,14" Typography.NumeralAlignment="Tabular"/>
                <TextBlock Text="Erkannter Wortlaut" Style="{StaticResource Caption}"/>
                <TextBlock Name="Original" Margin="0,4,0,15" TextWrapping="Wrap" FontSize="18"/>
                <Expander Name="Overlap" Visibility="Collapsed" Foreground="#245965" FontWeight="SemiBold"
                    Margin="0,0,0,14" HorizontalContentAlignment="Stretch">
                  <Border Background="#EEF6F6" CornerRadius="6" Padding="12,9" Margin="0,6,0,0">
                    <TextBlock Name="OverlapText" Foreground="#173C50" FontWeight="Normal" TextWrapping="Wrap"
                        Typography.NumeralAlignment="Tabular" LineHeight="21"/>
                  </Border>
                </Expander>
                <TextBlock Text="Deutscher Untertitel" Style="{StaticResource Caption}" Margin="0,0,0,6"/>
                <TextBox Name="Translation" FontSize="18" AcceptsReturn="True" TextWrapping="Wrap" VerticalScrollBarVisibility="Auto"
                    MinHeight="73" MaxHeight="146" AutomationProperties.Name="Deutscher Untertitel"/>
                <DockPanel Margin="0,14,0,0">
                  <TextBlock Name="Decision" DockPanel.Dock="Right" Foreground="#526B80" FontSize="14" Margin="8,0,0,0"/>
                  <CheckBox Name="Include" VerticalContentAlignment="Center" Content="Als Untertitel aufnehmen"/>
                </DockPanel>
              </StackPanel>
            </StackPanel>
          </Border>
        </StackPanel>
      </StackPanel>
    </ScrollViewer>
    <StackPanel Grid.Row="2">
      <TextBlock Name="Notice" TextWrapping="Wrap" Foreground="#944307" FontWeight="SemiBold" Margin="0,0,0,10" AutomationProperties.LiveSetting="Assertive"/>
      <DockPanel LastChildFill="False">
        <Button Name="Cancel" Content="Auftrag abbrechen…" DockPanel.Dock="Left" Padding="11,9"/>
        <Button Name="Primary" DockPanel.Dock="Right" Style="{StaticResource Action}"/>
        <Button Name="Save" Content="Korrektur bestätigen" DockPanel.Dock="Right" Margin="0,0,10,0"/>
      </DockPanel>
    </StackPanel>
  </Grid>
</Grid>
</Window>
'@)
    $views = @{}
    foreach ($name in 'Import','Refresh','Jobs','Count','Reduce','Simulation','Origin','Phase','BindingLabel','Title','Detail','Meter','Progress',
        'Bar','Body','Hint','HintTitle','HintText','Editor','Prev','Next','Index','Filter','ReasonBox','Reason','NoRows',
        'Fields','Original','Overlap','OverlapText','Translation','Start','End','Span','Speech','Decision','Include','Notice','Primary','Save','Cancel') {
        $views[$name] = $window.FindName($name)
    }
    if ($Pilot) {
        $window.Title = 'Smairys · Künstlicher Test mit lokaler Zustellung'
        $views.Import.Visibility = 'Collapsed'
    }
    $views.Reduce.IsChecked = ![System.Windows.SystemParameters]::ClientAreaAnimation
    $state = @{ jobs=@(); job=$null; row=$null; items=@(); index=0; filter=0; filling=$false; dirty=$false
        requests=@{}; sequence=0; applied=0; previousPhase=$null; available=$false; copyOnly=$false }
    $phases = @{
        ready='Bereit zur Analyse'; analyzing='Analyse läuft'; paused='Pausiert'; failed='Prüfung unterbrochen'
        review='Einzelprüfung'; checked='Einzelprüfung abgeschlossen'; approved='Freigabe erteilt'
        sending='Übergabe offen'; verified='Zuletzt bestätigt'; stale='Quelle prüfen'; cancelled='Abgebrochen'
        deliveryReview='Versand prüfen'
    }
    function Set-Visible($Control, $Show) {
        $Control.Visibility = $Show ? 'Visible' : 'Collapsed'
    }
    function Set-Notice([string] $Text) {
        $views.Notice.Text = $Text
        Set-Visible $views.Notice $Text
    }
    function Test-VerifiedModel($Job) {
        return $Job.provenance -ceq 'verified' -and $Job.simulated -eq $false
    }
    function Set-StudioActions {
        $job = $state.job
        $phase = $job.phase
        $free = !$state.requests.command
        $locked = !$free -or !$state.available
        $views.Refresh.IsEnabled = $free -and !$state.requests.poll
        $views.Import.IsEnabled = !$Pilot -and $free -and $state.available
        $views.Jobs.IsEnabled = !$locked
        $views.Editor.IsEnabled = !$locked -or $state.copyOnly
        foreach ($field in $views.Start,$views.End,$views.Translation) { $field.IsReadOnly = $state.copyOnly }
        $views.Filter.IsEnabled = $views.Include.IsEnabled = !$locked
        $views.Prev.IsEnabled = !$locked -and $state.index -gt 0
        $views.Next.IsEnabled = !$locked -and $state.index+1 -lt $state.items.Count
        $views.Cancel.IsEnabled = !$locked
        Set-Visible $views.Cancel ($phase -in 'ready','analyzing','paused','failed','review','checked')
        $views.Save.IsEnabled = !$locked -and $state.dirty
        Set-Visible $views.Save ($phase -eq 'checked' -and $state.filter -ne 3 -and $state.row -and (Test-VerifiedModel $job))
        $action = switch ($phase) {
            'ready' { 'Analyse starten' }
            'analyzing' { 'Pausieren' }
            'paused' { 'Fortsetzen' }
            'failed' { 'Erneut versuchen' }
            'review' { if ($state.row) { $views.Include.IsChecked ? 'Stelle bestätigen' : 'Auslassung bestätigen' } }
            'checked' {
                if ($state.filter -eq 3) {
                    if ($state.row) { $views.Include.IsChecked ? 'Stelle bestätigen' : 'Auslassung bestätigen' }
                } elseif (!(Test-VerifiedModel $job)) { if ($state.row) { 'Korrektur bestätigen' } }
                elseif ($job.rows.include -contains $true) { 'Freigabe prüfen…' }
                else { 'Keine Spur erforderlich…' }
            }
        }
        Set-Visible $views.Primary $action
        $views.Primary.Content = $action
        $allowed = !$locked
        if ($phase -in 'ready','failed','paused' -and $state.requests.analysis) { $allowed = $false }
        if ($phase -eq 'checked' -and $state.filter -ne 3) {
            $allowed = $allowed -and ((Test-VerifiedModel $job) ? (!$state.dirty -and $job.done -eq $job.total) : $state.dirty)
        }
        $views.Primary.IsEnabled = $allowed
    }
    function Update-StudioSpan {
        try {
            $ms = (Read-StudioTime $views.End.Text) - (Read-StudioTime $views.Start.Text)
            $views.Span.Text = $ms -gt 0 ? ('{0:0.###} s' -f ($ms/1000)) : 'Zeit prüfen'
        } catch { $views.Span.Text = 'Zeit prüfen' }
    }
    function Show-StudioOverlap($Row) {
        # Compare original half-open intervals across filters. Display holds
        # and manual edits must not fabricate or erase a temporal relation.
        $views.Overlap.IsExpanded = $false
        $views.OverlapText.Text = ''
        $views.Overlap.Header = ''
        Set-Visible $views.Overlap $false
        if (!$Row -or $state.job.phase -notin 'review','checked') { return }
        $from = $Row.speechStart
        $to = $Row.speechEnd
        if (($from -isnot [long] -and $from -isnot [int]) -or ($to -isnot [long] -and $to -isnot [int]) -or
            $from -lt 0 -or $from -ge $to) { return }
        $blocks = foreach ($other in $state.job.rows) {
            if ($other.id -eq $Row.id) { continue }
            $a = $other.speechStart
            $b = $other.speechEnd
            if (($a -isnot [long] -and $a -isnot [int]) -or ($b -isnot [long] -and $b -isnot [int]) -or
                $a -lt 0 -or $a -ge $b -or $a -ge $to -or $b -le $from) { continue }
            $start = [math]::Max([long]$a,[long]$from)
            $end = [math]::Min([long]$b,[long]$to)
            $span = (Format-StudioTime $start) + ' – ' + (Format-StudioTime $end)
            $text = $other.original ? $other.original : 'Kein Wortlaut erkannt'
            if ($other.de) {
                $label = if (!$other.reviewed) { $other.include ? 'Vorschlag' : 'Zurückgestellt' }
                    else { $other.include ? 'Aufgenommen' : 'Ausgelassen' }
                $text += [Environment]::NewLine + $label + '   ' + $other.de
            }
            $span + [Environment]::NewLine + $text
        }
        if (!$blocks) { return }
        $views.Overlap.Header = "Zeitüberschneidungen ($(@($blocks).Count))"
        $views.OverlapText.Text = $blocks -join ([Environment]::NewLine * 2)
        Set-Visible $views.Overlap $true
    }
    function Show-StudioRow([int] $Index) {
        $state.filling = $true
        $rows = $state.items
        $state.index = [math]::Max(0,[math]::Min($Index,$rows.Count-1))
        $n = $state.index
        $state.row = $row = $rows[$n]
        $views.Index.Text = $row ? "$($n+1) von $($rows.Count)" : 'Keine Stellen'
        $views.NoRows.Text = $state.job.total -eq 0 ? 'Keine Dialogvorschläge vorhanden.' : 'Hier sind keine Stellen übrig. Wähle einen anderen Filter.'
        Set-Visible $views.NoRows (!$row)
        Set-Visible $views.Fields $row
        $reason = if ($row -and $state.filter -eq 3) {
            $hint = 'Möglicher französischer Einwurf. Nur ein Texthinweis. Vor dem Einfügen gegenhören.'
            if ($state.job.modelOrigin -eq 'local') { $hint += ' Nach dem Bestätigen ist ein neuer Modellbeleg nötig.' }
            $hint
        } else { $row.reason }
        Set-Visible $views.ReasonBox $reason
        $views.Reason.Text = $reason
        $views.Start.Text = Format-StudioTime $row.start
        $views.End.Text = Format-StudioTime $row.end
        $views.Translation.Text = $row.de
        $views.Original.Text = $row.original ? $row.original : 'Kein Wortlaut erkannt'
        Show-StudioOverlap $row
        $views.Include.IsChecked = $row.include -eq $true
        $views.Decision.Text = if ($row.requiresDecision -eq $false) { 'Automatisch ausgelassen' }
            elseif ($row.reviewed) { 'Geprüft' } else { 'Offen' }
        Set-Visible $views.Speech ($null -ne $row.speechStart -and $null -ne $row.speechEnd)
        $views.Speech.Text = 'Ursprünglicher Zeitraum   ' + (Format-StudioTime $row.speechStart) + '   –   ' + (Format-StudioTime $row.speechEnd)
        Update-StudioSpan
        $state.filling = $state.dirty = $false
        Set-StudioActions
    }
    function Select-StudioFilter([int] $Filter, $RowId) {
        $state.filling = $true
        $state.filter = $views.Filter.SelectedIndex = $Filter
        $rows = $state.job.rows
        $state.items = @(switch ($Filter) {
            0 { $rows | Where-Object { $_.flagged -and !$_.reviewed } }
            1 { $rows | Where-Object { !$_.reviewed } }
            2 { $rows | Where-Object { $_ } }
            3 {
                $ids = [System.Collections.Generic.HashSet[long]]::new([long[]]@($state.job.switchCandidates))
                $rows | Where-Object { $_.requiresDecision -eq $false -and $_.reviewed -and !$_.include -and !$_.flagged -and $ids.Contains($_.id) }
            }
        })
        $next = [array]::IndexOf([long[]]@($state.items | ForEach-Object { $_.id }),[long]$RowId)
        Show-StudioRow $next
    }
    function Show-StudioJob($Job, [bool] $KeepRow = $false) {
        $previousId = $state.job.id
        $oldRow = $state.row.id
        $state.job = $Job
        $phase = $Job.phase
        $views.Title.Text = $Job ? $Job.title : 'Analyse öffnen'
        $views.Title.ToolTip = $Job.title
        $views.BindingLabel.Text = $Job.label
        $views.Phase.Text = $Job ? $phases[$phase] : 'Lokales Studio'
        $views.Detail.Text = $Job ? $Job.detail : 'Wähle einen abgeschlossenen Analyseordner mit completion.json.'
        $views.Origin.Text = if ($Job.modelOrigin -eq 'pilot') { 'Testbetrieb · Modell simuliert' }
            elseif ($Job.simulated -or $Job.provenance -eq 'simulated') { 'Übersetzung simuliert' }
            elseif ($Job.modelOrigin -eq 'local') { 'Modellbeleg für Entwurf · Text bearbeitet' }
            else { 'Modellherkunft offen' }
        Set-Visible $views.Simulation ($Job -and (!(Test-VerifiedModel $Job) -or $Job.modelOrigin -eq 'pilot' -or $Job.editedTranslations -gt 0))
        Set-Visible $views.Meter ($Job.total -gt 0)
        $views.Bar.Maximum = [math]::Max(1,[int]$Job.total)
        $views.Bar.Value = [int]$Job.done
        $views.Progress.Text = "$($Job.done) von $($Job.total) geprüft"
        $editable = $phase -in 'review','checked'
        Set-Visible $views.Editor $editable
        Set-Visible $views.Hint (!$editable)
        $views.HintTitle.Text = switch ($phase) {
            'ready' { 'Zweite Prüfung starten' }
            'analyzing' { 'Ton und Text werden geprüft' }
            'paused' { 'An der letzten Prüfung anknüpfen' }
            'failed' { 'Ursache prüfen' }
            'stale' { 'Zugriff und Fassung prüfen' }
            'approved' { 'Zustellung noch unbestätigt' }
            'sending' { 'Antwort steht aus' }
            'deliveryReview' { 'Zustellung nicht bestätigt' }
            'verified' { 'Letzte Lesebestätigung' }
            'cancelled' { 'Auftrag beendet' }
            default { 'Nur notwendige Untertitel' }
        }
        $views.HintText.Text = switch ($phase) {
            'ready' { 'Prüfe Ton und Text der vorhandenen Analyse. Der ursprüngliche Entwurf bleibt erhalten.' }
            'analyzing' { 'Die Analyse wird automatisch aktualisiert. Du kannst sie pausieren und später fortsetzen.' }
            'paused' { 'Zum Wiederanlauf „Fortsetzen“ wählen. Ein laufender Arbeitsschritt kann noch auslaufen.' }
            'failed' { 'Prüfe die Fehlerursache vor dem nächsten Versuch.' }
            'stale' { 'Dieser Stand ist für die Freigabe gesperrt.' }
            'approved' { 'Nach der gesonderten Zielbindung kann die Zustellung automatisch erfolgen. Die Lesebestätigung steht noch aus.' }
            'sending' { 'Warte auf die Rückmeldung zur freigegebenen Fassung.' }
            'deliveryReview' { 'Prüfe den Versand und die aktive Fassung beim Empfänger.' }
            'verified' { 'Die übermittelte Entscheidung wurde damals bestätigt. Der aktuelle Stand beim Empfänger wurde nicht erneut abgefragt.' }
            'cancelled' { 'Bei einem Abbruch gibt es keine Freigabe.' }
            default { 'Öffne mit „Analyse öffnen…“ einen Auftrag. Prüfe auffällige Dialoge zuerst und bestätige anschließend jede Entscheidung.' }
        }
        $count = $Job.switchCandidates.Count
        $views.Filter.Items[3].Content = "Sprachwechsel ($count)"
        Set-Visible $views.Filter.Items[3] ($count -gt 0)
        if ($editable -and $count) { $views.Detail.Text += ' Mögliche Einwürfe im Filter „Sprachwechsel“.' }
        $filter = if ($KeepRow -and $previousId -eq $Job.id -and ($state.filter -ne 3 -or $count)) { $state.filter }
            elseif ($phase -eq 'checked') { 2 }
            elseif (@($Job.rows | Where-Object { $_.flagged -and !$_.reviewed }).Count) { 0 }
            else { 1 }
        Select-StudioFilter $filter ($KeepRow ? $oldRow : $null)
        if ($editable -and !(Test-VerifiedModel $Job)) { Set-Notice 'Du kannst Stellen bearbeiten. Die Freigabe ist gesperrt.' }
        $views.Body.BeginAnimation([System.Windows.UIElement]::OpacityProperty,$null)
        if ($state.previousPhase -and $state.previousPhase -ne $phase -and !$views.Reduce.IsChecked -and [System.Windows.SystemParameters]::ClientAreaAnimation) {
            $fade = [System.Windows.Media.Animation.DoubleAnimation]::new(.72,1.0,[TimeSpan]::FromMilliseconds(160))
            $fade.FillBehavior = 'Stop'
            $views.Body.BeginAnimation([System.Windows.UIElement]::OpacityProperty,$fade)
        }
        $state.previousPhase = $phase
    }
    function Set-StudioSnapshot($Reply, [string] $Action) {
        if (!$Reply.ok -or !($Reply.jobs -is [array])) { throw 'Ungültige Rückmeldung.' }
        $versions = @{}
        foreach ($previous in $state.jobs) { $versions[$previous.id] = $previous.version }
        foreach ($job in $Reply.jobs) {
            if (!$phases.ContainsKey($job.phase) -or !$job.id -or $null -eq $job.version -or
                $job.simulated -isnot [bool] -or $job.done -lt 0 -or $job.total -lt $job.done -or
                ($job.stream -isnot [long] -and $job.stream -isnot [int]) -or $job.stream -lt 0 -or
                [string]::IsNullOrWhiteSpace($job.label) -or $job.label -match '[\\/]' -or
                $job.title -match '[\\/]' -or !$job.title) { throw 'Ungültiger Auftrag.' }
            if ($versions[$job.id] -gt $job.version) { return }
        }
        $keepContext = $views.Overlap.IsExpanded -and !$state.dirty -and $Action -notin 'edit','import'
        $priorJob = $state.job
        $priorRow = $state.row.id
        $state.available = $true
        $state.copyOnly = $false
        $chosenId = if ($Action -eq 'import' -or !$state.job) { $Reply.selected } else { $state.job.id }
        $state.jobs = @($Reply.jobs)
        $selected = [array]::IndexOf(@($state.jobs | ForEach-Object { $_.id }),$chosenId)
        if ($selected -lt 0 -and $state.jobs.Count) { $selected = 0 }
        $state.filling = $true
        $views.Count.Text = [string]$state.jobs.Count
        $views.Jobs.ItemsSource = @($state.jobs | ForEach-Object { [pscustomobject]@{Name=$_.title; Label=$_.label; Phase=$phases[$_.phase]} })
        $views.Jobs.SelectedIndex = $selected
        $state.filling = $false
        Set-Notice ''
        $moreSwitches = $state.filter -eq 3 -and $state.jobs[$selected].switchCandidates.Count -gt 0
        $keepRow = $Action -ne 'import' -and ($Action -ne 'edit' -or $moreSwitches) -and
            $state.job.id -ceq $chosenId -and $state.job.phase -eq $state.jobs[$selected].phase
        Show-StudioJob $state.jobs[$selected] $keepRow
        if ($keepContext -and $state.job.id -ceq $priorJob.id -and $state.job.version -eq $priorJob.version -and
            $state.row.id -eq $priorRow -and $views.Overlap.Visibility -eq 'Visible') {
            $views.Overlap.IsExpanded = $true
        }
    }
    function Test-Discard {
        if (!$state.dirty) { return $true }
        if ($Verify) { return $false }
        $answer = [System.Windows.MessageBox]::Show($window,'Ungespeicherte Änderung verwerfen?', 'Stelle verlassen','YesNo','Question','No')
        if ($answer -ne 'Yes') { return $false }
        Show-StudioRow $state.index
        return $true
    }
    function New-StudioReleaseDialog($Job) {
        $dialog = [System.Windows.Markup.XamlReader]::Parse(@'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" Title="Freigabe prüfen"
    WindowStartupLocation="CenterOwner" Width="675" Height="575" MinWidth="500" MinHeight="480" Background="#F4F7FA"
    FontSize="15" Foreground="#142C45" FontFamily="Segoe UI">
  <DockPanel Margin="25">
    <StackPanel DockPanel.Dock="Top">
      <TextBlock Name="NameLabel" FontSize="21" FontWeight="SemiBold" TextTrimming="CharacterEllipsis"/>
      <TextBlock Name="BindingLabel" Margin="0,3,0,0" Foreground="#006D68" FontWeight="SemiBold" TextWrapping="Wrap"/>
      <TextBlock Name="ReleaseInfo" Margin="0,10,0,15" TextWrapping="Wrap" Text="Prüfe die endgültigen Zeiten und Texte. Nach gesonderter Zielbindung kann diese Fassung automatisch zugestellt werden."/>
    </StackPanel>
    <StackPanel DockPanel.Dock="Bottom">
      <CheckBox Name="Consent" Margin="0,15,0,16" Content="Ich habe diese Fassung geprüft und gebe sie frei."/>
      <StackPanel Orientation="Horizontal" HorizontalAlignment="Right">
        <Button IsCancel="True" Padding="16,8" Content="Zurück" Margin="0,0,12,0"/>
        <Button Name="Confirm" IsEnabled="False" Padding="16,8" Content="Fassung freigeben" Foreground="White" Background="#006D68"/>
      </StackPanel>
    </StackPanel>
    <TextBox Name="Final" FontFamily="Consolas" TextWrapping="Wrap" IsReadOnly="True" VerticalScrollBarVisibility="Auto" Padding="14"/>
  </DockPanel>
</Window>
'@)
        $dialog.FindName('NameLabel').Text = $Job.title
        $dialog.FindName('NameLabel').ToolTip = $Job.title
        $dialog.FindName('BindingLabel').Text = $Job.label
        $lines = @($Job.rows | Where-Object include | Sort-Object start | ForEach-Object {
            (Format-StudioTime $_.start) + '  –  ' + (Format-StudioTime $_.end)
            $_.de
            ''
        })
        if (!$lines.Count) {
            $dialog.FindName('ReleaseInfo').Text = 'Nach gesonderter Zielbindung kann diese Entscheidung automatisch zugestellt werden.'
            $dialog.FindName('Consent').Content = 'Ich bestätige, dass keine Spur erforderlich ist.'
            $dialog.FindName('Confirm').Content = 'Entscheidung bestätigen'
            $lines = @('Diese Fassung enthält keine Untertitel. Es wird keine Untertiteldatei erzeugt.')
        }
        $dialog.FindName('Final').Text = $lines -join [Environment]::NewLine
        $dialog.FindName('Consent').Add_Checked({ [System.Windows.Window]::GetWindow($this).FindName('Confirm').IsEnabled=$true })
        $dialog.FindName('Consent').Add_Unchecked({ [System.Windows.Window]::GetWindow($this).FindName('Confirm').IsEnabled=$false })
        $dialog.FindName('Confirm').Add_Click({ [System.Windows.Window]::GetWindow($this).DialogResult=$true })
        $dialog
    }
    function Confirm-StudioRelease($Job) {
        if ($Verify -or $state.filter -eq 3 -or !(Test-VerifiedModel $Job) -or $Job.phase -ne 'checked' -or $state.dirty -or $Job.done -ne $Job.total) { return $false }
        $dialog = New-StudioReleaseDialog $Job
        $dialog.Owner = $window
        return $dialog.ShowDialog() -eq $true
    }

    # Die Fensterereignisse bleiben auf dem STA-Thread. Auch lange Prüfungen blockieren ihn nicht.
    function Show-StudioRequestError($Action, [string] $Message) {
        $state.available = $false
        $state.copyOnly = $Action -eq 'edit' -and $state.dirty
        if ($state.copyOnly) { $Message += ' Eingaben vor dem Aktualisieren markieren und mit Strg+C kopieren.' }
        Set-Notice $Message
    }
    function Send-StudioRequest([hashtable] $Payload) {
        $key = switch ($Payload.action) { 'list' {'poll'} 'analyze' {'analysis'} default {'command'} }
        if ($state.requests[$key] -or $state.requests.command) { return }
        # Nur der separate MED-Teststarter übergibt einen Pilotaufruf. Immer im temporären CLI-Modus.
        if ($Pilot) {
            if ($Payload.action -notin 'list','edit','cancel','approve' -or
                ($Payload.action -ne 'list' -and $Payload.id -cne $env:STUDIO_WINDOW_ID)) { return }
            if ($Payload.action -eq 'approve' -and !(& $Pilot $Payload.version)) {
                Set-Notice 'Testziel nicht bestätigt. Bitte aktualisieren.'
                return
            }
        }
        $process = [Diagnostics.Process]::new()
        try {
            $utf8 = [Text.UTF8Encoding]::new($false,$true)
            $process.StartInfo = [Diagnostics.ProcessStartInfo]@{
                FileName='node.exe'; WorkingDirectory=$PSScriptRoot; UseShellExecute=$false; CreateNoWindow=$true
                RedirectStandardInput=$true; RedirectStandardOutput=$true; RedirectStandardError=$true
                StandardInputEncoding=$utf8; StandardOutputEncoding=$utf8
            }
            foreach ($arg in '--disable-warning=ExperimentalWarning','tools/studio-cli.mjs') { $process.StartInfo.ArgumentList.Add($arg) }
            if ($Pilot) { $process.StartInfo.ArgumentList.Add('--test-local') }
            [void]$process.Start()
            $stdout = $process.StandardOutput.ReadToEndAsync()
            $stderr = $process.StandardError.ReadToEndAsync()
            $process.StandardInput.WriteLine(($Payload | ConvertTo-Json -Compress -Depth 6))
            $process.StandardInput.Close()
            $state.sequence++
            $state.requests[$key] = @{ process=$process; stdout=$stdout; stderr=$stderr; seq=$state.sequence; action=$Payload.action }
            if ($key -ne 'poll') { Set-Notice 'Anfrage wird verarbeitet…' }
        } catch {
            $process.Dispose()
            Show-StudioRequestError $Payload.action 'Anfrage konnte nicht starten. Node.js und den Studio-Ordner prüfen.'
        }
        Set-StudioActions
    }
    function Receive-StudioRequests {
        foreach ($key in @($state.requests.Keys)) {
            $request = $state.requests[$key]
            $process = $request.process
            if (!$process.HasExited -or !$request.stdout.IsCompleted -or !$request.stderr.IsCompleted) { continue }
            $state.requests.Remove($key)
            try {
                if ($key -ne 'command' -and ($state.dirty -or $state.requests.command)) { continue }
                if ($request.seq -lt $state.applied) { $state.refreshSoon = $true; continue }
                $reply = $request.stdout.GetAwaiter().GetResult() | ConvertFrom-Json -AsHashtable
                if (!$reply.ok -or $process.ExitCode -ne 0) {
                    if (!$reply.error -or $reply.error -match '[\\/]') { throw 'Keine verlässliche Rückmeldung.' }
                    $state.available = $request.action -eq 'edit' -and !$reply.ok -and $reply.validation -eq $true
                    $state.copyOnly = !$state.available -and $request.action -eq 'edit'
                    if ($state.copyOnly) {
                        Set-Notice ($reply.error + ' Eingaben vor dem Aktualisieren markieren und mit Strg+C kopieren.')
                    } else { Set-Notice $reply.error }
                    continue
                }
                Set-StudioSnapshot $reply $request.action
                if ($Pilot -and $request.action -eq 'approve') { $state.pilotChecks = 4 }
                $state.applied = $request.seq
            } catch {
                Show-StudioRequestError $request.action 'Status nicht bestätigt. Bitte aktualisieren und die letzte Entscheidung kontrollieren.'
            } finally {
                $process.Dispose()
                Set-StudioActions
            }
        }
    }
    function Invoke-StudioAction([string] $Action) {
        $job = $state.job
        if (!$job -or !$state.available -or $state.requests.command) { return }
        $payload = @{ action=$Action; id=$job.id; version=$job.version }
        switch ($Action) {
            'edit' {
                if (!$state.row -or $job.phase -notin 'review','checked') { return }
                try {
                    $payload.rowId = $state.row.id
                    $payload.start = Read-StudioTime $views.Start.Text
                    $payload.end = Read-StudioTime $views.End.Text
                    $payload.de = $views.Translation.Text
                    $payload.include = $views.Include.IsChecked
                    if ($payload.end -le $payload.start) { throw 'Das Ende muss nach dem Beginn liegen.' }
                    if ($payload.include -and [string]::IsNullOrWhiteSpace($payload.de)) { throw 'Bitte einen deutschen Text eingeben oder die Stelle auslassen.' }
                } catch { Set-Notice $_.Exception.Message; return }
            }
            'cancel' {
                if ($Verify -or [System.Windows.MessageBox]::Show($window,'Diesen Auftrag wirklich abbrechen?', 'Auftrag abbrechen','YesNo','Warning','No') -ne 'Yes') { return }
            }
            'approve' {
                if (!(Confirm-StudioRelease $job)) { return }
                if (!$state.available -or $state.job.id -cne $job.id -or $state.job.version -ne $job.version) {
                    Set-Notice 'Der Stand hat sich geändert. Bitte erneut prüfen.'
                    return
                }
                $payload.confirmed = $true
            }
        }
        Send-StudioRequest $payload
    }

    $views.Reduce.Add_Checked({ $views.Body.BeginAnimation([System.Windows.UIElement]::OpacityProperty,$null) })
    $views.Refresh.Add_Click({ if (Test-Discard) { Send-StudioRequest @{action='list'} } })
    $views.Import.Add_Click({
        if ($Pilot) { return }
        if (!('Microsoft.Win32.OpenFolderDialog' -as [type])) {
            Set-Notice 'Ordnerauswahl fehlt. Studio in PowerShell 7 mit WPF und OpenFolderDialog öffnen.'
            return
        }
        if ($Verify -or !(Test-Discard)) { return }
        $picker = [Microsoft.Win32.OpenFolderDialog]::new()
        $picker.Title = 'Abgeschlossenen Analyseordner wählen'
        if ($picker.ShowDialog($window)) { Send-StudioRequest @{action='import';folder=$picker.FolderName} }
    })
    $views.Jobs.Add_SelectionChanged({
        if ($state.filling -or $views.Jobs.SelectedIndex -lt 0) { return }
        if (!(Test-Discard)) {
            $state.filling = $true
            $views.Jobs.SelectedIndex = [array]::IndexOf($state.jobs,$state.job)
            $state.filling = $false
            return
        }
        Set-Notice ''
        Show-StudioJob $state.jobs[$views.Jobs.SelectedIndex]
    })
    $views.Filter.Add_SelectionChanged({
        if ($state.filling) { return }
        if (Test-Discard) { Select-StudioFilter $views.Filter.SelectedIndex $null }
        else { $state.filling = $true; $views.Filter.SelectedIndex = $state.filter; $state.filling = $false }
    })
    $views.Next.Add_Click({ if (Test-Discard) { Show-StudioRow ($state.index+1) } })
    $views.Prev.Add_Click({ if (Test-Discard) { Show-StudioRow ($state.index-1) } })
    $change = {
        if (!$state.filling) {
            $state.dirty = $true
            $views.Decision.Text = 'Geändert'
            Update-StudioSpan
            Set-StudioActions
        }
    }
    foreach ($field in $views.Start,$views.End,$views.Translation) { $field.Add_TextChanged($change) }
    $views.Include.Add_Checked($change)
    $views.Include.Add_Unchecked($change)
    $views.Primary.Add_Click({
        switch ($state.job.phase) {
            { $_ -in 'ready','paused','failed' } { Invoke-StudioAction 'analyze' }
            'analyzing' { Invoke-StudioAction 'pause' }
            'review' { Invoke-StudioAction 'edit' }
            'checked' { Invoke-StudioAction (($state.filter -ne 3 -and (Test-VerifiedModel $state.job)) ? 'approve' : 'edit') }
        }
    })
    $views.Save.Add_Click({ Invoke-StudioAction 'edit' })
    $views.Cancel.Add_Click({ Invoke-StudioAction 'cancel' })
    $window.Add_Closing({ param($sender,$eventArgs)
        if (!(Test-Discard)) { $eventArgs.Cancel=$true; return }
        if ($state.requests.command -or $state.requests.analysis) {
            $eventArgs.Cancel = $Verify -or [System.Windows.MessageBox]::Show($window,
                'Eine Anfrage läuft noch. Beim Schließen kann sie weiterlaufen. Den Stand beim nächsten Start prüfen. Jetzt schließen?',
                'Anfrage offen','YesNo','Question','No') -ne 'Yes'
        }
    })
    Set-StudioSnapshot @{ok=$true;jobs=@()} 'list'
    if ($Verify) { & $Verify; return }
    $state.available = $false
    $timer = [System.Windows.Threading.DispatcherTimer]::new()
    $timer.Interval = [TimeSpan]::FromMilliseconds(150)
    $state.tick = 0
    $timer.Add_Tick({
        Receive-StudioRequests
        $state.tick++
        if (!$state.dirty -and !$state.requests.command -and !$state.requests.poll -and
            ($state.refreshSoon -or ($state.tick % 16 -eq 0 -and
                ($state.requests.analysis -or $state.jobs.phase -contains 'analyzing' -or $state.jobs.phase -contains 'sending' -or
                ($Pilot -and $state.jobs.phase -contains 'approved' -and $state.pilotChecks -gt 0))))) {
                if ($Pilot -and $state.pilotChecks -gt 0) { $state.pilotChecks-- }
            $state.refreshSoon = $false
            Send-StudioRequest @{action='list'}
        }
    })
    $window.Add_Loaded({ Send-StudioRequest @{action='list'}; $timer.Start() })
    try { [void]$window.ShowDialog() }
    finally {
        $timer.Stop()
        foreach ($request in $state.requests.Values) { $request.process.Dispose() }
    }
}

if ($MyInvocation.InvocationName -ne '.') { Show-WhisperStudio }
