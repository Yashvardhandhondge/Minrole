using System;
using System.Collections.Generic;

namespace SecureShift.Data.Models.Generated;

public partial class Appointment
{
    public int AppointmentId { get; set; }

    public string FullName { get; set; } = null!;

    public string WorkEmail { get; set; } = null!;

    public string Product { get; set; } = null!;

    public DateOnly PreferredDate { get; set; }

    public string Status { get; set; } = null!;

    public DateTime CreatedAt { get; set; }
}
